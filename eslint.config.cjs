'use strict';

const globals = require('globals');

const recommendedCoreRules = {
  'constructor-super':'error',
  'getter-return':'error',
  'no-const-assign':'error',
  'no-control-regex':'error',
  'no-debugger':'error',
  'no-dupe-args':'error',
  'no-dupe-class-members':'error',
  'no-dupe-keys':'error',
  'no-duplicate-case':'error',
  'no-fallthrough':'error',
  'no-func-assign':'error',
  'no-global-assign':'error',
  'no-import-assign':'error',
  'no-invalid-regexp':'error',
  'no-redeclare':'error',
  'no-self-assign':'error',
  'no-sparse-arrays':'error',
  'no-unreachable':'error',
  'no-unsafe-finally':'error',
  'use-isnan':'error',
  'valid-typeof':'error'
};

function memberPropertyName(node){
  if(!node||node.type!=='MemberExpression') return null;
  if(!node.computed&&node.property.type==='Identifier') return node.property.name;
  if(node.computed&&node.property.type==='Literal'&&typeof node.property.value==='string'){
    return node.property.value;
  }
  return null;
}

const noUnsafeDomSinksRule={
  meta:{
    type:'problem',
    docs:{description:'Reject dynamic HTML parsing sinks in application and tooling code.'},
    schema:[],
    messages:{
      innerHTML:'Do not assign dynamic content to innerHTML. Build DOM nodes; assigning an empty string to clear a node is allowed.',
      outerHTML:'Do not assign to outerHTML. Replace nodes through safe DOM APIs.',
      documentWrite:'Do not use document.write().',
      insertAdjacentHTML:'Do not use insertAdjacentHTML(). Build DOM nodes instead.'
    }
  },
  create(context){
    return {
      AssignmentExpression(node){
        const property=memberPropertyName(node.left);
        if(property==='outerHTML'){
          context.report({node,messageId:'outerHTML'});
        }else if(property==='innerHTML'&&
            !(node.operator==='='&&node.right.type==='Literal'&&node.right.value==='')){
          context.report({node,messageId:'innerHTML'});
        }
      },
      CallExpression(node){
        const property=memberPropertyName(node.callee);
        if(property==='insertAdjacentHTML'){
          context.report({node,messageId:'insertAdjacentHTML'});
        }else if(property==='write'&&node.callee.object&&
            node.callee.object.type==='Identifier'&&node.callee.object.name==='document'){
          context.report({node,messageId:'documentWrite'});
        }
      }
    };
  }
};

const securityPlugin={
  rules:{'no-unsafe-dom-sinks':noUnsafeDomSinksRule}
};

const sharedRules = {
  ...recommendedCoreRules,
  'no-undef': 'error',
  'no-unused-vars': ['error', {
    args: 'all',
    argsIgnorePattern: '^_',
    varsIgnorePattern: '^_',
    caughtErrors: 'all',
    caughtErrorsIgnorePattern: '^_',
    ignoreRestSiblings: true
  }],
  'eqeqeq': ['error', 'smart'],
  'no-var': 'error',
  'prefer-const': 'error',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-script-url': 'error',
  'no-proto': 'error',
  'no-extend-native': 'error',
  'security/no-unsafe-dom-sinks':'error'
};

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      '_site/**',
      'docs/**'
    ]
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser
      }
    },
    plugins:{security:securityPlugin},
    rules: sharedRules
  },
  {
    files: ['app-entry.js','src/app.js'],
    languageOptions: {
      sourceType: 'module'
    }
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser
      }
    },
    plugins:{security:securityPlugin},
    rules: sharedRules
  },
  {
    files: ['sw.js'],
    languageOptions: {
      globals: {
        ...globals.serviceworker
      }
    }
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node
      }
    },
    plugins:{security:securityPlugin},
    rules: sharedRules
  },
  {
    files: ['tests/**/*.cjs'],
    languageOptions: {
      globals: {
        ...globals.browser
      }
    }
  },

  {
    files: ['scripts/test-deployed-pwa.cjs'],
    languageOptions: {
      globals: {
        ...globals.browser
      }
    }
  },
  {
    files: ['server.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node
      }
    },
    plugins:{security:securityPlugin},
    rules: sharedRules
  }
];
