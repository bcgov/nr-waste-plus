#!/usr/bin/env bash
#
# seed-minio-bucket.sh — Seed a PR MinIO bucket and verify presigned PUT/GET.
# Requires OC_SERVER, OC_TOKEN, OC_NAMESPACE, PR_NUMBER, OBJECT_STORAGE_BUCKET.
# OC_CLI_VERSION and OBJECT_STORAGE_REGION are optional.

set -uo pipefail

OC_CLI_VERSION="${OC_CLI_VERSION:-4.18}"
OBJECT_STORAGE_REGION="${OBJECT_STORAGE_REGION:-ca-central-1}"
OC=(oc --request-timeout=15s)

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
  # Create a standalone per-PR Job instead of instantiating from a shared
  # CronJob so concurrent PRs cannot garbage-collect each other's running Jobs.
  cat <<EOF | "${OC[@]}" apply -f -
apiVersion: batch/v1
kind: Job
metadata:
  name: ${JOB_NAME}
  namespace: ${OC_NAMESPACE}
  labels:
    app: nr-waste-plus-tools
    pr-number: "${PR_NUMBER}"
spec:
  backoffLimit: 0
  activeDeadlineSeconds: 300
  ttlSecondsAfterFinished: 600
  template:
    metadata:
      labels:
        app: nr-waste-plus-tools
        pr-number: "${PR_NUMBER}"
    spec:
      restartPolicy: Never
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: presign-smoke
          image: python:3.12-slim
          imagePullPolicy: IfNotPresent
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
          command:
            - /bin/sh
            - -c
          args:
            - |
              set -eu
              export HOME=/tmp
              pip install --quiet --no-cache-dir --target=/tmp/pylibs boto3==1.35.0
              export PYTHONPATH=/tmp/pylibs
              python - <<'PY'
              import os
              import urllib.request

              import boto3
              from botocore.config import Config

              endpoint = os.environ["MINIO_ENDPOINT"]
              base = os.environ["BASE_BUCKET"]
              pr = os.environ.get("PR_NUMBER", "0")
              bucket = base if pr in ("", "0") else f"{base}-pr-{pr}"
              key = "smoke-test-presigned.txt"
              payload = b"smoke-test-presigned-payload"

              s3 = boto3.client(
                  "s3",
                  endpoint_url=endpoint,
                  aws_access_key_id=os.environ["MINIO_ROOT_USER"],
                  aws_secret_access_key=os.environ["MINIO_ROOT_PASSWORD"],
                  region_name=os.environ.get("OBJECT_STORAGE_REGION", "ca-central-1"),
                  config=Config(
                      signature_version="s3v4",
                      s3={"addressing_style": "path"},
                  ),
              )

              try:
                  s3.head_bucket(Bucket=bucket)
              except s3.exceptions.ClientError:
                  s3.create_bucket(Bucket=bucket)

              put_url = s3.generate_presigned_url(
                  "put_object",
                  Params={"Bucket": bucket, "Key": key},
                  ExpiresIn=300,
              )
              get_url = s3.generate_presigned_url(
                  "get_object",
                  Params={"Bucket": bucket, "Key": key},
                  ExpiresIn=300,
              )

              request = urllib.request.Request(put_url, data=payload, method="PUT")
              with urllib.request.urlopen(request) as response:
                  if response.status != 200:
                      raise SystemExit(f"presigned PUT failed: HTTP {response.status}")

              with urllib.request.urlopen(get_url) as response:
                  fetched = response.read()
              if fetched != payload:
                  raise SystemExit(f"presigned GET payload mismatch: {fetched!r}")

              s3.delete_object(Bucket=bucket, Key=key)
              print(f"Presigned PUT and GET verified against {endpoint} (bucket {bucket}).")
              PY
          env:
            - name: MINIO_ENDPOINT
              value: http://nr-waste-plus-tools-minio.${OC_NAMESPACE}.svc.cluster.local:9000
            - name: MINIO_ROOT_USER
              valueFrom:
                secretKeyRef:
                  name: nr-waste-plus-tools-minio
                  key: root-user
            - name: MINIO_ROOT_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: nr-waste-plus-tools-minio
                  key: root-password
            - name: BASE_BUCKET
              valueFrom:
                secretKeyRef:
                  name: nr-waste-plus-tools-minio
                  key: bucket
            - name: PR_NUMBER
              value: "${PR_NUMBER}"
            - name: OBJECT_STORAGE_REGION
              value: "${OBJECT_STORAGE_REGION}"
          resources:
            requests:
              cpu: 25m
              memory: 64Mi
            limits:
              cpu: 200m
              memory: 256Mi
EOF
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

wait_for_job() {
  local job="$1"
  local timeout="$2"
  local deadline=$(( $(date +%s) + timeout ))
  local counts
  local succeeded_count
  local failed_count
  local poll_interval=2
  succeeded=0
  failed=0

  while [ "$(date +%s)" -lt "${deadline}" ]; do
    if ! counts=$(oc --request-timeout=15s get job "${job}" -n "${OC_NAMESPACE}" \
      -o jsonpath='{.status.succeeded}/{.status.failed}' 2>/dev/null); then
      echo "Could not read job ${job} status; retrying..."
      sleep 2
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
  echo "::error::Timed out waiting for job ${job} after ${timeout}s."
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
  wait_for_job "${JOB_NAME}" 300

  echo "--- job logs ---"
  "${OC[@]}" logs "job/${JOB_NAME}" -n "${OC_NAMESPACE}" --tail=100 || true
  if [ "${succeeded}" -lt 1 ]; then
    echo "--- job description ---"
    "${OC[@]}" describe "job/${JOB_NAME}" -n "${OC_NAMESPACE}" || true
  fi
  "${OC[@]}" delete "job/${JOB_NAME}" -n "${OC_NAMESPACE}" --ignore-not-found || true
  if [ "${succeeded}" -lt 1 ]; then
    echo "::error::Presigned PUT and GET verification failed for PR ${PR_NUMBER} (succeeded=${succeeded}, failed=${failed})."
    return 1
  fi
  echo "Presigned PUT and GET verified for PR ${PR_NUMBER}."
}

main "$@"
