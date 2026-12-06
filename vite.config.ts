import adapterNode from '@sveltejs/adapter-node';
import adapterNetlify from '@sveltejs/adapter-netlify';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const adapter = process.env.DEPLOY_TARGET === 'netlify' ? adapterNetlify() : adapterNode();

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter
    })
  ],
  server: {
    host: '127.0.0.1',
    port: 5173
  }
});
