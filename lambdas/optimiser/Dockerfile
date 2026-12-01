FROM public.ecr.aws/lambda/python:3.12

RUN pip install --no-cache-dir ortools>=9.11.4210

COPY solver.py ${LAMBDA_TASK_ROOT}/
COPY handler.py ${LAMBDA_TASK_ROOT}/

CMD ["handler.lambda_handler"]
