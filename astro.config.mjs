import react from '@astrojs/react';
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  integrations: [react()],
  devToolbar: { enabled: false },
  security: {
    // "Nothing is uploaded" is a rule here and not only a sentence: the browser refuses every other address.
    csp: {
      directives: [
        "default-src 'none'",
        "connect-src 'self'",
        "img-src 'self' blob:",
        "font-src 'self' blob: data:",
        "worker-src 'self' blob:",
        "form-action 'none'",
        "base-uri 'none'",
      ],
      styleDirective: { resources: ["'self'", "'unsafe-inline'"] },
    },
  },
});
