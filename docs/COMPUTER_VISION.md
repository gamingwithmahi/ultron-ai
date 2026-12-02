# ULTRON Computer Vision
- Enable **Computer Vision & image analysis** in Privacy Controls; it is off by default.
- Start the camera only by a button press; preview remains local. Capture one still frame, which stops the camera, then tick per-image consent before analysis.
- You can also use the mobile camera chooser or browser screen-sharing picker for one still frame.
- Screen sharing uses the browser picker and captures one still frame; the stream is stopped immediately.
- Client resizes/compresses to JPEG. Server accepts JPEG/PNG/WebP up to 3 MB.
- Authenticated, CSRF-protected `POST /api/vision/analyze`, limited to 8 requests per 15 minutes per process.
- Gemini receives one image and a bounded task prompt. ULTRON does not persist image bytes or results.
- No face recognition, identity matching, background camera, continuous monitoring, or external action execution.
- Hazard detection is advisory and may miss danger. This is visual language-model analysis/OCR, not calibrated bounding-box object detection or certified industrial inspection.
## Setup
Set `GEMINI_API_KEY` in Render's private environment; optionally set `GEMINI_MODEL` to an image-capable model available to the project. Deploy, enable the Privacy Control, select an image/task, consent, and analyze. Never put API keys in browser code or Git.
## Provider privacy
Images are sent to Google Gemini; provider-side handling follows Google's current terms and project settings. ULTRON itself does not store the image.
## Safety
All actions remain analysis-only. Gmail/WhatsApp sending, money transfer, real trading, publishing, deletion, and other consequential actions remain blocked or require existing human approval.
