// Node ESM resolve hook for tests: repo TS sources use extensionless
// relative imports (bundler resolution), which Node cannot resolve unaided.
export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !/\.[a-z0-9]+$/i.test(specifier)
  ) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      // Fall through to the default resolver for a clearer error.
    }
  }
  return nextResolve(specifier, context);
}
