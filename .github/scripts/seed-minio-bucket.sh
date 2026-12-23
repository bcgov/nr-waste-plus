#!/usr/bin/env bash
#
# seed-minio-bucket.sh — Seed a PR MinIO bucket and verify presigned PUT/GET.
# Requires OC_SERVER, OC_TOKEN, OC_NAMESPACE, PR_NUMBER, OBJECT_STORAGE_BUCKET.
# OC_CLI_VERSION is optional and defaults to 4.18.

set -uo pipefail

OC_CLI_VERSION="${OC_CLI_VERSION:-4.18}"
OC=(oc --request-timeout=15s)
# `--request-timeout` alone does not bound a call: one status poll hung for 76s
# in a run that passed its verification in the cluster. Reads go through
# `timeout` so a wedged connection surfaces as a failed attempt instead of
# quietly consuming the verification budget.
OC_CALL_TIMEOUT="${OC_CALL_TIMEOUT:-45}"
JOB_TEMPLATE="nr-waste-plus-tools-minio-presign"

ocq() {
  timeout "${OC_CALL_TIMEOUT}" "${OC[@]}" "$@"
}

# Diagnostics belong in a file, never in a captured value. `oc` writes its token
# warning to stderr and JSONPath output carries no trailing newline, so a merged
# `2>&1` capture could yield `1/0Warning: use TokenRequest tokens...` as one line.
# Anchored parsing then discarded a valid success and the Job timed out in the
# watcher even though the cluster had finished it.
if ! OC_ERR_FILE=$(mktemp -t seed-minio-stderr.XXXXXX 2>/dev/null) || [ -z "${OC_ERR_FILE}" ]; then
  OC_ERR_FILE="${TMPDIR:-/tmp}/seed-minio-stderr.$$"
  : > "${OC_ERR_FILE}" 2>/dev/null || OC_ERR_FILE=/dev/null
fi
trap 'case "${OC_ERR_FILE}" in ""|/dev/null) ;; *) rm -f "${OC_ERR_FILE}" ;; esac' EXIT

retry() {
  local attempts="$1"
  shift
  local attempt=1
  until "$@"; do
    if [ "${attempt}" -ge "${attempts}" ]; then
      echo "::error::Command failed after ${attempts} attempt(s): $*"
      return 1
    fi
    echo "Attempt ${attempt}/${attempts} failed; retrying in $((attempt * 5))s..."
    sleep $((attempt * 5))
    attempt=$((attempt + 1))
  done
}

login() {
  "${OC[@]}" login --server="${OC_SERVER}" --token="${OC_TOKEN}"
}

create_job() {
  local rendered patched owner
  rendered=$("${OC[@]}" create job --from="cronjob/${JOB_TEMPLATE}" "${JOB_NAME}" \
    -n "${OC_NAMESPACE}" --dry-run=client -o yaml) || return 1
  patched=$(printf '%s\n' "${rendered}" \
    | sed "/name: PR_NUMBER/{n;s/value: \"0\"/value: \"${PR_NUMBER}\"/;}")
  printf '%s\n' "${patched}" | grep -q "value: \"${PR_NUMBER}\"" || {
    echo "::error::PR_NUMBER was not patched into the ${JOB_NAME} job template."
    return 1
  }
  printf '%s\n' "${patched}" | "${OC[@]}" apply -f - || return 1

  # `oc create job --from=cronjob` sets a controller ownerReference back to the
  # template, which hands this Job to the CronJob controller's job-history
  # pruning. Every PR creates Jobs from the one shared template, so that
  # pruning is cross-run: a run that finished first could delete a Job another
  # run was still polling, and that run reported a passing check as
  # `succeeded=0, failed=0`. Orphan the Job so cleanup belongs to this script
  # and to ttlSecondsAfterFinished on the template, not to the CronJob.
  # A merge patch with null removes the key, so this is safe when the reference
  # is already absent.
  "${OC[@]}" patch job "${JOB_NAME}" -n "${OC_NAMESPACE}" --type=merge \
    -p '{"metadata":{"ownerReferences":null}}' >/dev/null || {
      echo "::error::Could not detach ${JOB_NAME} from cronjob/${JOB_TEMPLATE}."
      return 1
    }
  # Read the confirmation from stdout only. `oc` writes its token warning, and
  # intermittently memcache errors, to stderr even when the call succeeds, so
  # folding stderr into the captured value made a correctly detached Job look
  # like it still had an owner and failed this step on all eight retries.
  if ! owner=$(ocq get job "${JOB_NAME}" -n "${OC_NAMESPACE}" \
    -o jsonpath='{.metadata.ownerReferences[*].name}' 2>"${OC_ERR_FILE}"); then
    echo "::error::Could not read ${JOB_NAME} to confirm it is detached from cronjob/${JOB_TEMPLATE}: $(tr '\r\n' '  ' < "${OC_ERR_FILE}")"
    return 1
  fi
  if [ -n "${owner}" ]; then
    echo "::error::${JOB_NAME} still has ownerReference ${owner}; CronJob pruning can still reach it."
    return 1
  fi
  echo "Created ${JOB_NAME} with no CronJob ownerReference."
}

remove_bucket() {
  local pod_name
  pod_name=$("${OC[@]}" get pods -n "${OC_NAMESPACE}" -l app=nr-waste-plus-tools \
    -l deployment=nr-waste-plus-tools-minio -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true)
  if [ -z "${pod_name}" ]; then
    echo "MinIO pod not found; skipping bucket removal."
    return 0
  fi
  # shellcheck disable=SC2016
  "${OC[@]}" exec "${pod_name}" -n "${OC_NAMESPACE}" -c minio-init -- sh -c '
    mc --config-dir /tmp/.mc alias set local http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1 || exit 0
    mc --config-dir /tmp/.mc rm --recursive --force local/"$1" >/dev/null 2>&1 || true
    mc --config-dir /tmp/.mc rb --force local/"$1" >/dev/null 2>&1 || true
  ' _ "${OBJECT_STORAGE_BUCKET}" || true
  echo "Removed bucket ${OBJECT_STORAGE_BUCKET} (if it existed)."
}

cluster_recorded_completion() {
  local job="$1"
  local names
  names=$(ocq get events -n "${OC_NAMESPACE}" \
    --field-selector "reason=Completed,involvedObject.name=${job}" \
    -o jsonpath='{.items[*].metadata.name}' 2>/dev/null || true)
  [ -n "${names}" ]
}

wait_for_job() {
  local job="$1"
  local limit="$2"
  local deadline=$(( $(date +%s) + limit ))
  local counts succeeded_count failed_count detail
  local poll_interval=2
  local missing_reads=0
  succeeded=0
  failed=0

  while [ "$(date +%s)" -lt "${deadline}" ]; do
    if ! counts=$(ocq get job "${job}" -n "${OC_NAMESPACE}" \
      -o jsonpath='{.status.succeeded}/{.status.failed}' 2>"${OC_ERR_FILE}"); then
      # Read stderr, but from its own stream. A collected Job, an expired token
      # and an unreachable API server used to look identical here, and only the
      # first of them can already mean the check passed.
      detail=$(tr '\r\n' '  ' < "${OC_ERR_FILE}")
      if printf '%s' "${detail}" | grep -qi "not found"; then
        missing_reads=$(( missing_reads + 1 ))
        echo "Job ${job} is not readable (missing read ${missing_reads}/3)..."
        # A finished Job may be collected before a poll lands on it. The
        # Completed event is the cluster's own record that the smoke test ran
        # to success, so recover the verdict instead of failing the PR.
        if [ "${missing_reads}" -ge 3 ] && cluster_recorded_completion "${job}"; then
          echo "::warning::Job ${job} was collected before this poll observed it, but the cluster recorded it as Completed. Reporting the presigned PUT and GET check as passed."
          succeeded=1
          return 0
        fi
      else
        missing_reads=0
        echo "Could not read job ${job}: ${detail}"
      fi
      poll_interval=$(( poll_interval < 10 ? poll_interval * 2 : 10 ))
      sleep "${poll_interval}"
      continue
    fi
    missing_reads=0
    # `.status.failed` is absent while a Job has no failures, so the real payload
    # is "1/" on success and "0/" while running, not "1/0". A regex requiring a
    # digit after the slash rejects both and would time out a passing Job. Accept
    # an empty side, and take the last line in case stdout ever carries more than
    # the jsonpath output.
    counts=$(printf '%s\n' "${counts}" | tail -n 1)
    if ! printf '%s' "${counts}" | grep -qE '^[0-9]*/[0-9]*$'; then
      echo "Unexpected status payload for ${job}: [${counts}] $(tr '\r\n' '  ' < "${OC_ERR_FILE}")"
      poll_interval=$(( poll_interval < 10 ? poll_interval * 2 : 10 ))
      sleep "${poll_interval}"
      continue
    fi
    succeeded_count="${counts%%/*}"
    failed_count="${counts##*/}"
    succeeded_count="${succeeded_count:-0}"
    failed_count="${failed_count:-0}"
    if [ "${succeeded_count}" -ge 1 ] || [ "${failed_count}" -ge 1 ]; then
      succeeded="${succeeded_count}"
      failed="${failed_count}"
      return 0
    fi
    poll_interval=$(( poll_interval < 10 ? poll_interval * 2 : 10 ))
    echo "Waiting for job ${job} (succeeded=${succeeded_count}, failed=${failed_count})..."
    sleep "${poll_interval}"
  done
  echo "::error::Timed out waiting for job ${job} after ${limit}s; it never reported success or failure."
  return 1
}

main() {
  : "${OC_SERVER:?OC_SERVER is required}"
  : "${OC_TOKEN:?OC_TOKEN is required}"
  : "${OC_NAMESPACE:?OC_NAMESPACE is required}"
  : "${PR_NUMBER:?PR_NUMBER is required}"
  : "${OBJECT_STORAGE_BUCKET:?OBJECT_STORAGE_BUCKET is required}"
  JOB_NAME="minio-presign-pr${PR_NUMBER}-${GITHUB_RUN_ATTEMPT:-1}-$(date +%s)"

  if ! command -v oc >/dev/null 2>&1; then
    local url="https://mirror.openshift.com/pub/openshift-v4/clients/ocp/stable-${OC_CLI_VERSION}/openshift-client-linux.tar.gz"
    echo "Downloading OpenShift CLI from ${url}..."
    wget --timeout=15 --tries=3 "${url}" -qO oc.tar.gz || {
      echo "::error::Failed to download the OpenShift CLI."
      return 1
    }
    tar -xzf oc.tar.gz oc || {
      rm -f oc.tar.gz
      echo "::error::Failed to extract the OpenShift CLI."
      return 1
    }
    rm -f oc.tar.gz
    sudo mv oc /usr/local/bin/oc
  fi

  echo "Logging in to ${OC_SERVER}..."
  retry 8 login || return 1
  retry 2 remove_bucket || echo "::warning::Could not remove ${OBJECT_STORAGE_BUCKET}; continuing."

  echo "Creating in-cluster verification job ${JOB_NAME}..."
  retry 8 create_job || return 1
  wait_for_job "${JOB_NAME}" 300 || true

  echo "--- job logs ---"
  "${OC[@]}" logs "job/${JOB_NAME}" -n "${OC_NAMESPACE}" --tail=100 || true
  if [ "${succeeded}" -lt 1 ]; then
    echo "--- job description ---"
    "${OC[@]}" describe "job/${JOB_NAME}" -n "${OC_NAMESPACE}" || true
    # describe returns nothing useful once the Job is collected, and a missing
    # Job was indistinguishable from an unfinished one here. Events outlive the
    # object, so they are the only surviving record of why it went.
    echo "--- retained events for ${JOB_NAME} ---"
    ocq get events -n "${OC_NAMESPACE}" --sort-by=.lastTimestamp 2>/dev/null |
      grep -F "${JOB_NAME}" || echo "(no retained events for ${JOB_NAME})"
  fi
  "${OC[@]}" delete "job/${JOB_NAME}" -n "${OC_NAMESPACE}" --ignore-not-found || true
  if [ "${succeeded}" -lt 1 ]; then
    echo "::error::Presigned PUT and GET verification failed for PR ${PR_NUMBER} (succeeded=${succeeded}, failed=${failed})."
    return 1
  fi
  echo "Presigned PUT and GET verified for PR ${PR_NUMBER}."
}

main "$@"
