import { defineConfig } from 'vite';

// Repo is published at https://nisan-cb.github.io/govmap-api/
// so assets need to be served from the /govmap-api/ subpath.
export default defineConfig({
  base: '/govmap-api/',
});
