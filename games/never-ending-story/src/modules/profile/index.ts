/** Public entry of the profile module. Pure TS parts (schema, registry) are public entries too, for the Worker and tests. */
export * from './schema.ts';
export * from './registry.ts';
export { startProfiles, refreshProfiles, loadCachedProfiles } from './client.ts';
export { default as ProfileAdmin } from './ProfileAdmin.svelte';
