# Passcode Press — Pokémon GO Meetup Promo Card Generator

An unofficial, 100% client-side helper built for **GitHub Pages** to generate double-sided printable promo code cards for local Pokémon GO community meetups.

Unredeemed promo codes and uploaded images are processed strictly inside the browser—nothing is ever sent to a server.

## Features

- **Front postcard upload:** Drag and drop any PNG, JPG, WebP, or SVG meetup graphic (embedded once at 350 DPI across all front cards in the exported PDF).
- **One-code-per-line input (plus CSV/TXT import):** Paste a list of codes (or full Web Store links), detect and remove accidental duplicate single-use codes in one click, and automatically paginate batches of any size.
- **Pre-filled Web Store QR codes + printed code text:** Every card's QR code points directly to:
  ```text
  https://store.pokemongo.com/offer-redemption?passcode=YOUR_CODE
  ```
  alongside customizable instruction text and the printed monospace code.
- **True vector PDF download & direct print:**
  - **18 per sheet (`3 × 6` spaced Canva match)** or **`3 × 6` flush print-shop guillotine**
  - **10 per sheet (`2 × 5` standard `3.5" × 2"` / Avery 8371 business cards)**
  - **US Letter (`8.5" × 11"`)** and **A4 (`210 × 297 mm`)**
  - Automatic horizontal column mirroring on back sheets so **Front Card #1** and **Back Card #1** align on the exact same card when printed double-sided (**Flip on Long Edge**).
  - Live **Duplex X-Ray** preview tab + millimeter back-side calibration nudge for home printers.

---

## Run Locally

Because the app uses ES modules (`<script type="module">`), open it over a quick local static server:

```bash
cd /Users/jnavarm/Documents/projects/pogo-code-cards
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

---

## Host Free on GitHub Pages

No build step or Node dependencies are required—GitHub Pages serves the folder directly:

1. Initialize git and push to a new GitHub repository:
   ```bash
   cd /Users/jnavarm/Documents/projects/pogo-code-cards
   git init
   git add .
   git commit -m "Initial commit: Pokémon GO promo card sheet generator"
   git branch -M main
   git remote add origin https://github.com/jesusnm4/pogo-code-cards.git
   git push -u origin main
   ```
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`** and **`/ (root)`**, and click **Save**.
4. Your page will go live at `https://jesusnm4.github.io/pogo-code-cards/` within ~60 seconds.

---

## Print Shop Checklist (FedEx Office, Staples, Local Press)

When bringing the downloaded `.pdf` to a print counter or printing at home:

- **Scale:** `100% / Actual Size` (do **not** select "Fit to Printable Area")
- **Double-Sided Mode:** `Print on both sides — Flip on Long Edge`
- **Recommended Paper:** `80–110 lb Cover` (`215–300 gsm`) uncoated or matte cardstock (glossy coatings can cause glare when scanning QR codes outdoors)
