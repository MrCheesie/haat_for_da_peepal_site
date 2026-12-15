import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import vercel from '@astrojs/vercel';

// https://astro.build/config
export default defineConfig({
    site: 'https://haat-of-the-peepal.vercel.app',
    integrations: [preact()],
    adapter: vercel({ maxDuration: 30 }),
    server: { port: 4321 },
    // Astro ignores a standalone vite.config.js, so Vite settings live here.
    // Dev-server host allow-list (needed for the serveo tunnel).
    vite: {
        server: {
            allowedHosts: [
                '3e4ea60c73c87b23-103-85-9-48.serveousercontent.com',
                '.loca.lt'
            ],
        },
    },
});
