FROM golang:1.26.8 AS golang
FROM python:3.12.12-slim
COPY --from=golang /usr/local/go /usr/local/go
ENV PATH="/usr/local/go/bin:${PATH}" PYTHONDONTWRITEBYTECODE=1 PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 GOTOOLCHAIN=local GOPROXY=off GOWORK=off GOCACHE=/tmp/go-build GOMODCACHE=/tmp/go-mod GOMAXPROCS=2 HOME=/tmp
RUN pip install --no-cache-dir pytest==8.4.2 numpy==2.2.6 pandas==2.2.3 scipy==1.15.3 statsmodels==0.14.5 httpx==0.28.1 ortools==9.14.6206
WORKDIR /job
USER 65534:65534
ENTRYPOINT ["python", "/job/engine.py", "/job/payload.json"]
