import os
import requests

url = "http://localhost:8000/api/upload_pdf"
UPLOAD_DIR = "uploads"

for filename in os.listdir(UPLOAD_DIR):
    if filename.lower().endswith(".pdf"):
        path = os.path.join(UPLOAD_DIR, filename)
        print(f"Uploading: {filename}")

        with open(path, "rb") as f:
            r = requests.post(url, files={"file": f})

        print("Status:", r.status_code)
        print(r.json())
        print("-" * 60)


'''
import os
import requests

URL = "http://localhost:8000/api/upload_pdf"
UPLOAD_DIR = "uploads"

for filename in os.listdir(UPLOAD_DIR):
    if filename.lower().endswith(".pdf"):
        print(f"Uploading {filename}")
        with open(os.path.join(UPLOAD_DIR, filename), "rb") as f:
            r = requests.post(URL, files={"file": f})
        print(r.json())
        print("-" * 50)

'''