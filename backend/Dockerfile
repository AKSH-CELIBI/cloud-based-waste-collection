# Production container for FastAPI (AWS Lambda via Mangum OR EC2/Fargate via Uvicorn)
FROM public.ecr.aws/lambda/python:3.12

COPY requirements.txt ${LAMBDA_TASK_ROOT}/
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt

COPY app ${LAMBDA_TASK_ROOT}/app
COPY alembic.ini ${LAMBDA_TASK_ROOT}/
COPY alembic ${LAMBDA_TASK_ROOT}/alembic

# Default CMD for AWS Lambda; override with `uvicorn app.main:app` for container/EC2
CMD ["app.main.handler"]
