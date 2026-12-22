// Tests import `act` from 'react' (React 18.3 exports it). Preact keeps `act` in
// `preact/test-utils`, so this shim gives the tests the same module surface they had.
export * from 'preact/compat';
export { default } from 'preact/compat';
export { act } from 'preact/test-utils';
