const RESTYLE_PREFIXES = [
  'bg-',
  'border',
  'rounded',
  'shadow',
  'ring',
  'outline',
  'text-',
  'font-',
  'leading-',
  'tracking-',
  'p-',
  'px-',
  'py-',
  'pt-',
  'pb-',
  'pl-',
  'pr-',
  'ps-',
  'pe-',
]

const ALLOWED_LAYOUT_CLASSES = new Set([
  'text-left',
  'text-center',
  'text-right',
  'text-justify',
  'text-start',
  'text-end',
  'text-wrap',
  'text-nowrap',
  'text-balance',
  'text-pretty',
])

const EXEMPT_LAYOUT_CONTAINERS = new Set([
  'CardContent',
  'DialogBody',
  'TabsContent',
  'ErrorBoundary',
])

function findTopLevelColon(value) {
  let bracketDepth = 0
  let parenDepth = 0
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch === '[') bracketDepth++
    else if (ch === ']' && bracketDepth > 0) bracketDepth--
    else if (ch === '(') parenDepth++
    else if (ch === ')' && parenDepth > 0) parenDepth--
    else if (ch === ':' && bracketDepth === 0 && parenDepth === 0) return i
  }
  return -1
}

function stripVariants(token) {
  let current = token.trim()
  while (true) {
    const idx = findTopLevelColon(current)
    if (idx === -1) break
    current = current.slice(idx + 1)
  }
  if (current.startsWith('!')) current = current.slice(1)
  if (current.endsWith('!')) current = current.slice(0, -1)
  return current
}

function isRestyleClass(token) {
  const base = stripVariants(token)
  if (!base || ALLOWED_LAYOUT_CLASSES.has(base)) return false
  return RESTYLE_PREFIXES.some((prefix) =>
    prefix.endsWith('-')
      ? base.startsWith(prefix)
      : base === prefix || base.startsWith(`${prefix}-`),
  )
}

function extractReturnedStrings(stmt) {
  if (!stmt) return []
  if (stmt.type === 'ReturnStatement') {
    return extractStaticStrings(stmt.argument)
  }
  if (stmt.type === 'BlockStatement') {
    return stmt.body.flatMap((child) => extractReturnedStrings(child))
  }
  if (stmt.type === 'IfStatement') {
    return [...extractReturnedStrings(stmt.consequent), ...extractReturnedStrings(stmt.alternate)]
  }
  if (stmt.type === 'SwitchStatement') {
    return stmt.cases.flatMap((switchCase) =>
      switchCase.consequent.flatMap((child) => extractReturnedStrings(child)),
    )
  }
  return []
}

function extractStaticStrings(node) {
  if (!node) return []
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return [node.value]
  }
  if (node.type === 'TemplateLiteral') {
    return node.quasis.map((q) => q.value.cooked ?? '')
  }
  if (node.type === 'JSXExpressionContainer') {
    return extractStaticStrings(node.expression)
  }
  if (node.type === 'CallExpression') {
    return node.arguments.flatMap((arg) => extractStaticStrings(arg))
  }
  if (node.type === 'ConditionalExpression') {
    return [...extractStaticStrings(node.consequent), ...extractStaticStrings(node.alternate)]
  }
  if (node.type === 'LogicalExpression') {
    return [...extractStaticStrings(node.left), ...extractStaticStrings(node.right)]
  }
  if (node.type === 'ArrayExpression') {
    return node.elements.flatMap((el) => extractStaticStrings(el))
  }
  if (node.type === 'ObjectExpression') {
    return node.properties.flatMap((prop) => {
      if (prop.type !== 'Property' || prop.computed) return []
      if (prop.key?.type === 'Literal' && typeof prop.key.value === 'string') {
        return [prop.key.value]
      }
      if (prop.key?.type === 'Identifier') {
        return [prop.key.name]
      }
      return []
    })
  }
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    return extractStaticStrings(node.body)
  }
  if (node.type === 'BlockStatement') {
    return extractReturnedStrings(node)
  }
  return []
}

const plugin = {
  meta: {
    name: 'ds',
  },
  rules: {
    'no-restyle': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow visual restyle classes on design-system primitives outside src/components/ui; keep external className for layout only.',
        },
        messages: {
          noRestyle:
            "Do not restyle UI primitive <{{component}}> with '{{className}}'. Keep external className for layout only, or add a formal variant in src/components/ui.",
          noRestyleVariant:
            "Do not restyle UI variant helper {{helper}}() with '{{className}}'. Keep external className for layout only, or add a formal variant in src/components/ui.",
        },
      },
      create(context) {
        const filename = context.filename ?? ''
        if (filename.replaceAll('\\', '/').includes('/src/components/ui/')) {
          return {}
        }

        const uiComponents = new Map()
        const uiVariantHelpers = new Map()

        return {
          ImportDeclaration(node) {
            const source = node.source?.value
            if (typeof source !== 'string') return
            if (source !== '#/components/ui' && !source.startsWith('#/components/ui/')) return

            for (const spec of node.specifiers) {
              if (spec.type !== 'ImportSpecifier') continue
              const importedName = spec.imported?.name
              const localName = spec.local?.name
              if (!importedName || !localName) continue
              if (/^[A-Z]/.test(importedName) && !EXEMPT_LAYOUT_CONTAINERS.has(importedName)) {
                uiComponents.set(localName, importedName)
              } else if (/^[a-z][A-Za-z0-9]*Variants$/.test(importedName)) {
                uiVariantHelpers.set(localName, importedName)
              }
            }
          },
          JSXOpeningElement(node) {
            if (node.name?.type !== 'JSXIdentifier') return
            const localName = node.name.name
            const componentName = uiComponents.get(localName)
            if (!componentName) return

            for (const attr of node.attributes) {
              if (attr.type !== 'JSXAttribute' || attr.name?.name !== 'className') continue
              const rawStrings = extractStaticStrings(attr.value)
              for (const str of rawStrings) {
                for (const token of str.split(/\s+/)) {
                  if (isRestyleClass(token)) {
                    context.report({
                      node: attr,
                      messageId: 'noRestyle',
                      data: {
                        component: componentName,
                        className: token,
                      },
                    })
                    return
                  }
                }
              }
            }
          },
          CallExpression(node) {
            if (node.callee?.type !== 'Identifier') return
            const helperName = uiVariantHelpers.get(node.callee.name)
            if (!helperName) return

            for (const arg of node.arguments) {
              if (arg?.type !== 'ObjectExpression') continue
              for (const prop of arg.properties) {
                if (prop.type !== 'Property' || prop.computed) continue
                const keyName =
                  prop.key?.type === 'Identifier'
                    ? prop.key.name
                    : prop.key?.type === 'Literal' && typeof prop.key.value === 'string'
                      ? prop.key.value
                      : null
                if (keyName !== 'className' && keyName !== 'class') continue

                const rawStrings = extractStaticStrings(prop.value)
                for (const str of rawStrings) {
                  for (const token of str.split(/\s+/)) {
                    if (isRestyleClass(token)) {
                      context.report({
                        node: prop,
                        messageId: 'noRestyleVariant',
                        data: {
                          helper: helperName,
                          className: token,
                        },
                      })
                      return
                    }
                  }
                }
              }
            }
          },
        }
      },
    },
  },
}

export default plugin
