import { defineConfig, passthroughImageService } from "astro/config";

// No images on this site, so skip sharp entirely.
export default defineConfig({
  image: { service: passthroughImageService() },
});
