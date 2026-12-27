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
      insertAdjacentHTML:'Do not use insertAdjacentHTML(). Build DOM nodes instead.',
      contextualFragment:'Do not parse untrusted HTML with createContextualFragment(). Build DOM nodes instead.',
      domParser:'Do not parse HTML with DOMParser(). Build DOM nodes instead.',
      srcdoc:'Do not assign or set iframe srcdoc content.'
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
        }else if(property==='srcdoc'){
          context.report({node,messageId:'srcdoc'});
        }
      },
      NewExpression(node){
        const constructorName=node.callee.type==='Identifier'
          ?node.callee.name:memberPropertyName(node.callee);
        if(constructorName==='DOMParser'){
          context.report({node,messageId:'domParser'});
        }
      },
      CallExpression(node){
        const property=memberPropertyName(node.callee);
        if(property==='insertAdjacentHTML'){
          context.report({node,messageId:'insertAdjacentHTML'});
        }else if(property==='createContextualFragment'){
          context.report({node,messageId:'contextualFragment'});
        }else if(property==='write'&&node.callee.object&&
            node.callee.object.type==='Identifier'&&node.callee.object.name==='document'){
          context.report({node,messageId:'documentWrite'});
        }else if(property==='setAttribute'&&node.arguments[0]&&
            node.arguments[0].type==='Literal'&&String(node.arguments[0].value).toLowerCase()==='srcdoc'){
          context.report({node,messageId:'srcdoc'});
        }
      }
    };
  }
};

function isTimerCallee(callee){
  if(callee.type==='Identifier') return callee.name==='setTimeout'||callee.name==='setInterval';
  if(callee.type==='MemberExpression'){
    const property=memberPropertyName(callee);
    const object=callee.object;
    return (property==='setTimeout'||property==='setInterval')&&
      object.type==='Identifier'&&['window','globalThis','self'].includes(object.name);
  }
  return false;
}

function isStringCodeArgument(node){
  return Boolean(node&&(
    (node.type==='Literal'&&typeof node.value==='string')||
    node.type==='TemplateLiteral'||
    (node.type==='BinaryExpression'&&node.operator==='+')
  ));
}

const noDynamicCodeRule={
  meta:{
    type:'problem',
    docs:{description:'Reject dynamic code constructors, string timers and remote executable resource loading.'},
    schema:[],
    messages:{
      functionCall:'Do not invoke the Function constructor directly.',
      stringTimer:'Do not pass source text to setTimeout or setInterval; pass a function callback.',
      imageConstructor:'Do not create Image objects as an implicit outbound network request.',
      remoteImport:'Dynamic imports must resolve to local modules.'
    }
  },
  create(context){
    return {
      CallExpression(node){
        const calleeName=node.callee.type==='Identifier'?node.callee.name:memberPropertyName(node.callee);
        if(calleeName==='Function'){
          context.report({node,messageId:'functionCall'});
        }else if(isTimerCallee(node.callee)&&isStringCodeArgument(node.arguments[0])){
          context.report({node,messageId:'stringTimer'});
        }
      },
      NewExpression(node){
        const constructorName=node.callee.type==='Identifier'?node.callee.name:memberPropertyName(node.callee);
        if(constructorName==='Function'){
          context.report({node,messageId:'functionCall'});
        }else if(constructorName==='Image'){
          context.report({node,messageId:'imageConstructor'});
        }
      },
      ImportExpression(node){
        const source=node.source;
        const value=source&&source.type==='Literal'&&typeof source.value==='string'
          ?source.value
          :source&&source.type==='TemplateLiteral'&&source.expressions.length===0
            ?source.quasis[0].value.cooked:null;
        const hasRemoteScheme=typeof value==='string'&&
          /^[a-z][a-z0-9+.-]*:/i.test(value)&&!/^node:/i.test(value);
        if(value===null||hasRemoteScheme||value.startsWith('//')){
          context.report({node,messageId:'remoteImport'});
        }
      }
    };
  }
};

const securityPlugin={
  rules:{
    'no-unsafe-dom-sinks':noUnsafeDomSinksRule,
    'no-dynamic-code':noDynamicCodeRule
  }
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
  'security/no-unsafe-dom-sinks':'error',
  'security/no-dynamic-code':'error'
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
    },
    // Node test harnesses load local ESM modules through pathToFileURL().
    // Runtime .js/.mjs modules keep the strict static-import requirement.
    rules: {
      'security/no-dynamic-code': 'off'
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
