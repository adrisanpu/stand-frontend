import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const css = postcss.parse(readFileSync('src/styles/glow.css', 'utf8'))

function ruleContaining(selector) {
  let result
  css.walkRules(rule => {
    if (rule.selector.replace(/\s+/g, ' ').includes(selector)) result = rule
  })
  if (!result) throw new Error(`Missing CSS rule: ${selector}`)
  return result
}

function declaration(rule, property) {
  let value
  rule.walkDecls(property, decl => { value = decl.value })
  return value
}

describe('game configuration theme', () => {
  it('sets the dark palette for both the editor and creation view', () => {
    const rule = ruleContaining('html.dark-mode .admin-dialog.game-configuration,')
    expect(rule.selector).toContain('.game-configuration .game-gate')
    expect(declaration(rule, '--color-background')).toBe('#181715')
    expect(declaration(rule, '--color-surface')).toBe('#24221F')
    expect(declaration(rule, '--color-text-main')).toBe('#FAF8F4')
    expect(declaration(rule, 'color-scheme')).toBe('dark')
  })

  it('styles dark inputs and status messages without overriding previews', () => {
    const input = ruleContaining('html.dark-mode .admin-dialog.game-configuration :is( input:not([type])')
    expect(input.selector).toContain(':not(.participant-preview *)')
    expect(input.selector).toContain(':not(.home-canvas-frame *)')
    expect(declaration(input, 'background-color')).toBe('#181715')
    expect(declaration(ruleContaining('html.dark-mode .admin-dialog.game-configuration :is(.text-red-200'), 'color')).toBe('#FCA5A5')
    expect(declaration(ruleContaining('html.dark-mode .admin-dialog.game-configuration :is(.text-amber-300'), 'color')).toBe('#FCD34D')
  })

  it('styles creation cards in dark mode and legacy borders in light mode', () => {
    expect(declaration(ruleContaining('html.dark-mode .game-configuration :is(.game-gate-feature'), 'background')).toBe('#24221F')
    expect(declaration(ruleContaining('html.light-mode .game-configuration :is( [class~="border-white/10"]'), 'border-color')).toBe('#DEDBD5')
  })

  it('uses subtle dark borders without changing preview colors or text', () => {
    for (const [opacity, alpha] of [['10', '0.12'], ['15', '0.17'], ['20', '0.22'], ['25', '0.28']]) {
      const rule = ruleContaining(`html.dark-mode .game-configuration :where([class~="border-current/${opacity}"])`)
      expect(rule.selector).toContain(':not(.participant-preview *)')
      expect(rule.selector).toContain(':not(.home-canvas-frame *)')
      expect(declaration(rule, 'border-color')).toBe(`rgba(250, 248, 244, ${alpha})`)
      expect(declaration(rule, 'color')).toBeUndefined()
    }
  })
})
