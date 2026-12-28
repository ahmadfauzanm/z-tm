// Small correctness-focused baseline; avoid imposing a formatting rewrite.
export default [{
    files: ['**/*.user.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    rules: {
        'no-debugger': 'error',
        'no-dupe-args': 'error',
        'no-dupe-keys': 'error',
        'no-duplicate-case': 'error',
        'no-invalid-regexp': 'error',
        'no-unsafe-finally': 'error',
        // Catches reading a const/let before its declaration (the 2.19.0 sync crash).
        'no-use-before-define': ['error', { functions: false, classes: false, variables: false }],
    },
}];
