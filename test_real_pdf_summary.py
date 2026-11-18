import os
import sys
import base64
import json
import urllib.request
import urllib.error
import time

API_KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")

if not API_KEY:
    print("Error: GEMINI_API_KEY or GOOGLE_API_KEY not set.")
    sys.exit(1)

pdf_path = r"D:\Desktop\research_project\42378726.pdf"

if not os.path.exists(pdf_path):
    print(f"Error: File not found: {pdf_path}")
    sys.exit(1)

file_size_mb = os.path.getsize(pdf_path) / (1024 * 1024)
print(f"[*] Reading exact project PDF: {pdf_path} ({file_size_mb:.2f} MB)")

with open(pdf_path, "rb") as f:
    pdf_bytes = f.read()

pdf_base64 = base64.b64encode(pdf_bytes).decode("utf-8")
print(f"[*] Base64 size: {len(pdf_base64) / (1024*1024):.2f} MB")

model = "gemini-3.1-flash-lite"
url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={API_KEY}"

# Prompt matching the brief summary request
payload = {
    "contents": [
        {
            "role": "user",
            "parts": [
                {
                    "inline_data": {
                        "mime_type": "application/pdf",
                        "data": pdf_base64
                    }
                },
                {
                    "text": "Please provide a brief 2-3 sentence summary of this paper."
                }
            ]
        }
    ]
}

data = json.dumps(payload).encode("utf-8")
req = urllib.request.Request(
    url,
    data=data,
    headers={"Content-Type": "application/json"},
    method="POST"
)

print(f"[*] Sending request to {model}...")
start_time = time.time()

try:
    with urllib.request.urlopen(req) as resp:
        elapsed = time.time() - start_time
        status = resp.status
        body = resp.read().decode("utf-8")
        print(f"\n[+] SUCCESS! HTTP Status: {status} (took {elapsed:.2f}s)")
        result = json.loads(body)
        try:
            text = result["candidates"][0]["content"]["parts"][0]["text"]
            print(f"\n--- Model Response ---\n{text}\n----------------------")
        except Exception:
            print("Response:", body)
        
        usage = result.get("usageMetadata", {})
        print("\nToken Usage:", json.dumps(usage, indent=2))

except urllib.error.HTTPError as e:
    elapsed = time.time() - start_time
    err_body = e.read().decode("utf-8")
    print(f"\n[-] FAILED! HTTP Error: {e.code} {e.reason} (took {elapsed:.2f}s)")
    print("Response Body:")
    try:
        err_json = json.loads(err_body)
        print(json.dumps(err_json, indent=2))
    except Exception:
        print(err_body)
except Exception as e:
    print(f"\n[-] Unexpected Error: {e}")
