FROM python:3.12-slim

WORKDIR /app
COPY run_sim.py ./
COPY web/ ./web/

ENV PORT=7860
EXPOSE 7860

CMD ["python", "run_sim.py", "--lan", "--no-browser"]
