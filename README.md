# Interactive Photo Canvas

A lightweight static web app for capturing or uploading a photo, annotating it freehand, adding project-status stickers, and exporting the result as a PNG.

## Features

- **Camera & Upload**: Live camera preview with front/back camera switching (`Flip`), or upload/capture via the device file picker (`Upload`).
- **Freehand Drawing & Eraser**: 7 color swatches, adjustable brush size, and a non-destructive eraser that restores the original photo.
- **Project-Status Stickers**: Built-in `On Track`, `At Risk`, `Blocked`, `Done`, `In Progress`, `In Review`, `On Hold`, and `Not Started` badges that can be dragged, resized, rotated, and deleted.
- **Undo / Clear / Export**: Undo individual strokes or stickers, clear the canvas, retake/discard, download as `photo-canvas.png`, or share via the Web Share API.
- **Responsive & Theme-Aware**: Works on desktop and mobile with automatic light/dark mode.

## How to Run

Serve the folder over a local static server (required for live camera access in browsers):

```bash
# Using Python
python -m http.server 8000

# Or using Node.js
npx serve .
```

Then open `http://localhost:8000` in your browser. (Live camera access via `getUserMedia` requires `localhost` or HTTPS.)

## Swapping in Figma Stickers

The sticker definitions live in the `STICKERS` array near the top of `app.js`. By default, each entry generates an inline SVG pill badge from `label`, `color`, and `icon`.

To use your exported Figma stickers (PNG or SVG):

1. Put your exported files in a `stickers/` folder inside this project.
2. Add a `src` path to each entry in `STICKERS` in `app.js`:

```js
const STICKERS = [
  { label: 'On Track', src: 'stickers/on-track.png' },
  { label: 'At Risk', src: 'stickers/at-risk.png' },
  { label: 'Blocked', src: 'stickers/blocked.png' },
  { label: 'Done', src: 'stickers/done.png' }
];
```

Any item with a `src` property loads that image directly; any item without `src` falls back to the built-in SVG badge.
