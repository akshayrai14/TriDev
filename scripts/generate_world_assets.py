"""Generate original material maps offline; credentials never enter the web app."""
import base64
import io
import json
import pathlib
import re
import urllib.error
import urllib.parse
import urllib.request

from PIL import Image, ImageOps

ROOT = pathlib.Path(__file__).resolve().parents[1]
NAMES = ["sandstone", "plaster", "wood", "linen", "gamcha", "moss"]
PROMPT = """Create an original photorealistic PBR BASE COLOR MATERIAL ATLAS, exactly
3 columns by 2 rows, six equally sized SQUARE cells, filling the whole 1536x1024
image. NO gaps, NO labels, NO typography, NO border. Every cell must be an
orthographic straight-on flat surface scan with even neutral diffuse light, no
directional shading, no cast shadows, no perspective. Each separate cell should
tile seamlessly on all edges. Authentic, restrained materials from the old
riverfront of Varanasi, India, not fantasy or shiny game art.
Top left: warm light beige weathered sandstone paving slabs, irregular subtle
stone pores, small worn joints and delicate erosion, no plants.
Top middle: pale ivory lime plaster, softly mottled aged mineral surface, tiny
cracks and subtle wear, almost neutral white so a 3D material can tint it.
Top right: old warm medium-brown wooden riverboat planks, lengthwise vertical wood
grain, fine weathering and narrow joints, not heavily painted.
Bottom left: close-up off-white handwoven cotton cloth, small visible natural
threads, completely flat, no large folds or clothing silhouettes.
Bottom middle: authentic muted brick-red and ivory checked cotton gamcha cloth,
small woven checks, delicate threads, completely flat, no folds.
Bottom right: rough pale stone with irregular patches of dark olive-green river
moss and algae, damp granular surface, sparse moss rather than dense grass.
This is a technical material sheet for wrapping real volumetric 3D meshes.
Do not draw objects, architecture, people, boats, gods or scenes."""


def configuration():
    path = ROOT / "gptimage2_creds.txt"
    raw = path.read_bytes()
    text = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig")
    try:
        fields = json.loads(text)
    except json.JSONDecodeError:
        fields = {
            match.group(1).strip().lower(): match.group(2).strip().strip("\"'")
            for match in re.finditer(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*[:=]\s*(.+?)\s*$", text, re.M)
        }
    endpoint = fields.get("endpoint", "")
    deployment = fields.get("deployment_name", "")
    key = fields.get("api_key", "")
    parsed = urllib.parse.urlsplit(endpoint)
    if parsed.scheme != "https" or not parsed.hostname or not parsed.hostname.endswith((".openai.azure.com", ".services.ai.azure.com")):
        raise RuntimeError("The image endpoint must be the configured HTTPS Azure image service.")
    if not deployment or not key:
        raise RuntimeError("The local image configuration needs deployment_name and api_key.")
    return endpoint, deployment, key


def main():
    endpoint, deployment, key = configuration()
    if "/v1" in endpoint:
        url = endpoint.rstrip("/") + ("" if endpoint.rstrip("/").endswith("/images/generations") else "/images/generations")
        authentication = {"Authorization": f"Bearer {key}"}
    else:
        url = endpoint.rstrip("/") + f"/openai/deployments/{urllib.parse.quote(deployment, safe='')}/images/generations?api-version=2025-04-01-preview"
        authentication = {"api-key": key}
    payload = {"model": deployment, "prompt": PROMPT, "n": 1, "size": "1536x1024", "quality": "high", "output_format": "png"}
    request = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={**authentication, "Content-Type": "application/json"}, method="POST")
    print("Generating one original six-material atlas with the configured image deployment...", flush=True)
    try:
        with urllib.request.urlopen(request, timeout=420) as response:
            result = json.load(response)
    except urllib.error.HTTPError as error:
        try:
            detail = json.loads(error.read()).get("error", {})
            code = str(detail.get("code", "unknown"))
            message = str(detail.get("message", "")).replace(key, "[redacted]").replace(endpoint, "[configured endpoint]")
        except (json.JSONDecodeError, UnicodeDecodeError, AttributeError):
            code, message = "unreadable_response", ""
        raise RuntimeError(f"Image generation HTTP {error.code} ({code}): {message[:380]}") from None
    except urllib.error.URLError:
        raise RuntimeError("The configured image service could not be reached; no automatic retry was made.") from None
    data = result.get("data")
    if not isinstance(data, list) or len(data) != 1 or not isinstance(data[0].get("b64_json"), str):
        raise RuntimeError("Image service did not return the requested single base64 image.")
    image = Image.open(io.BytesIO(base64.b64decode(data[0]["b64_json"], validate=True))).convert("RGB")
    if image.width * 2 != image.height * 3:
        raise RuntimeError("The generated atlas does not have the requested 3:2 layout.")
    output = ROOT / "public" / "textures"
    output.mkdir(parents=True, exist_ok=True)
    review = ROOT / "test-results"
    review.mkdir(exist_ok=True)
    image.save(review / "generated-material-atlas.png")
    for index, name in enumerate(NAMES):
        x, y = index % 3, index // 3
        tile = image.crop((x * image.width // 3, y * image.height // 2, (x + 1) * image.width // 3, (y + 1) * image.height // 2)).resize((512, 512), Image.Resampling.LANCZOS)
        tile.save(output / f"{name}.webp", format="WEBP", quality=91, method=6)
        height = ImageOps.autocontrast(ImageOps.grayscale(tile), cutoff=1)
        height.save(output / f"{name}-height.webp", format="WEBP", quality=87, method=6)
    manifest = {"generator": "User-configured GPT image deployment", "purpose": "Original AI-generated material scans; not photographs of real ghats.", "prompt": PROMPT, "materials": NAMES, "resolution": 512}
    (output / "provenance.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({"generated_atlas": list(image.size), "materials": NAMES, "files": len(NAMES) * 2, "output": "public/textures"}, indent=2))


if __name__ == "__main__":
    main()
