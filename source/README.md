# MediaCore landing page

The GitHub Pages branch is separate from application releases. This source directory contains the standalone Mantine landing page. The branch root holds its static build.

To rebuild from this directory, copy the published screenshots and attribution file into Vite's public directory:

```sh
mkdir -p public
cp -R ../screenshots public/
cp ../logo-credits.txt public/
npm ci
npm run build
```

Copy the generated `dist/` contents to the branch root, retain `.nojekyll`, and publish only the Pages branch. The landing page does not connect to a MediaCore instance or include server credentials.
