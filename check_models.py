import os
from dotenv import load_dotenv

# Load .env from current directory
load_dotenv()

from groq import Groq

api_key = os.getenv("GROQ_API_KEY")
print(f"API Key loaded: {api_key[:20]}..." if api_key else "❌ API Key not found!")

client = Groq(api_key=api_key)
models = client.models.list()

print("\nAvailable Groq Models:")
print("="*80)
for model in models.data:
    print(f"  • {model.id}")
print("="*80)