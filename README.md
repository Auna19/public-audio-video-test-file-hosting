# Multilingual Audio & Video Test File Hosting Platform

> A production-ready, publicly accessible media hosting application developed to store sample recordings in Nigerian languages (Hausa, Igbo, Yoruba, Nigerian Pidgin, English, etc.) and automatically generate permanent direct public URLs with RFC 7233 byte-range streaming, full CORS headers, and raw binary delivery for external speech-to-text / ASR transcription engines.

Built with **Next.js 14 (App Router, 100% Pure JavaScript/JSX)**, **Tailwind CSS**, **Lucide Icons**, and native **Node.js 24 SQLite** with optional **Supabase** cloud integration.

---

## 🌟 Key Features

### 1. Direct Public Media Delivery for External Transcription
- **Permanent Raw Media URLs:** Generates direct public URLs matching `/api/media/file/<language_code>/<file_slug>_<hash>.<ext>`.
- **Preserved Extensions:** Strictly preserves audio/video extensions (`.wav`, `.mp3`, `.mp4`, `.webm`, etc.) required by downstream speech engines.
- **RFC 7233 Byte-Range Requests:** Streams media with `HTTP 206 Partial Content` and `Accept-Ranges: bytes` for fast seeking and audio scrubbing.
- **Full CORS Support:** Emits `Access-Control-Allow-Origin: *` so external client and server applications can import media directly.
- **External Import Simulator:** Includes `/test-import` simulating how Whisper/Speechmatics validates URLs, inspects headers, tests byte streams, and queues ASR jobs.

### 2. Multi-Language Audio, Video & Document Support
- **Built-In Languages:** Hausa (`ha`), Igbo (`ig`), Yoruba (`yo`), Nigerian Pidgin (`pcm`), English (`en`), and **Other / Custom Language** (`other`) for international samples (French, Arabic, Swahili, etc.).
- **Dynamic Categories:** Admins can register any language (e.g. Kanuri, Tiv, Fulfulde, Ibibio) via `/admin/languages`—synced dynamically across both public and admin views.
- **26 Validated Formats:**
  - **Audio:** `.wav`, `.mp3`, `.aac`, `.amr`, `.flac`, `.m4a`, `.oga`, `.ogg`, `.opus`, `.weba`
  - **Video:** `.mp4`, `.webm`, `.mov`, `.mkv`, `.avi`, `.m4v`, `.mpeg`, `.mpg`
  - **Documents / Text-to-Audio:** `.txt`, `.pdf` (with CMap Unicode extraction), `.docx`, `.doc`, `.csv`, `.json`, `.rtf`, `.md`

### 3. Text to Audio Studio (`/text-to-audio`)
- Interactive Web Speech API synthesizer with language presets and international voice matching (French, Arabic, Swahili, West African English).
- Browse uploaded text/PDF/Word documents, copy extracted text or direct URLs, and load any document directly into the studio player.

### 4. Public Media Library (`/`)
- Public visitors can browse, search, filter, paginate, and preview sample recordings with zero authentication, responsive mobile navigation, and Light/Dark mode toggle.
- Custom HTML5 audio, video, and text players with scrubber, playback rate, and volume controls.
- One-click **Copy Link** / **Copy Text** with instant toast notifications and direct **Download** preserving original filename and extension.

### 5. Administrator Studio (`/admin`)
- Protected by Next.js Edge Middleware (`src/middleware.js`) + HMAC-SHA256 signed cookies with login rate limiting.
- **Large File Uploads (>4 MB):** Automatically uses direct-to-Supabase signed upload URLs (`/api/media/upload-url`) to bypass serverless payload limits up to 100 MB.
- **Dashboard Overview (`/admin`):** Real-time metrics for Total Uploaded Files, Audio, Video, Text/Docs, Languages Represented, and Total Downloads.
- **Bulk Media Uploader (`/admin/upload`):** Drag-and-drop queue, direct text/URL publishing, and per-file language/tagging controls.
- **All Media Manager (`/admin/media`):** Table/Grid toggles, metadata editor modal, Public/Private toggle, and permanent deletion.
- **Languages Manager (`/admin/languages`), Audit History (`/admin/history`), and Settings (`/admin/settings`).**

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v20+ or v24+
- npm or pnpm

### Installation

1. Clone repository:
   ```bash
   git clone <repository_url>
   cd "Public Audio & Video Test File Hosting Platform"
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Setup environment variables:
   Create a `.env.local` file with your configuration:
   ```ini
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ADMIN_USERNAME=your_chosen_username
   ADMIN_PASSWORD=your_chosen_secure_password
   ADMIN_SECRET=your_random_secret_hmac_key
   # Supabase credentials (optional for cloud database/storage)
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_or_publishable_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_secret
   ```

4. Run the development server:
   ```bash
   npm run dev
   ```

5. Or build and run for production:
   ```bash
   npm run build
   npm start
   ```

Open [http://localhost:3000](http://localhost:3000) to view the public library.

---

## 🔐 Authentication & Access Control

Administrator authentication is secured via HMAC-SHA256 signed session cookies.

- **Configure your administrator credentials** inside `.env.local`:
  ```ini
  ADMIN_USERNAME=your_chosen_username
  ADMIN_PASSWORD=your_chosen_secure_password
  ADMIN_SECRET=your_random_secret_hmac_key
  ```
- **Login Portal:** Access the dashboard at `/login` or `/admin`.

---

## ⚡ Optional Supabase Setup

The application is pre-configured with `@supabase/supabase-js`:
1. Run `supabase/schema.sql` in your Supabase SQL Editor.
2. Add your Supabase project keys to `.env.local`:
   ```ini
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```

---

## 📜 Available Scripts

- `npm run dev`: Starts the Next.js development server
- `npm run build`: Compiles optimized Next.js production build
- `npm start`: Starts the Next.js production server
- `npm test`: Runs the unit test suite (`tests/core.test.mjs`)
- `npm run seed`: Generates initial synthetic sample media for testing
