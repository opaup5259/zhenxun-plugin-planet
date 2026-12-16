import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(rootDir, 'resources', 'data')

const arrayFiles = [
  'recipes.json',
  'items.json',
  'neighbors.json',
  'islands.json',
  'crossbreed.json',
  'guides.json',
  'codes.json',
]

for (const file of arrayFiles) {
  test(`static dataset ${file} has valid source/verified metadata on every entry`, () => {
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'))
    assert.ok(Array.isArray(raw), `${file} must be a JSON array`)
    assert.ok(raw.length > 0, `${file} must not be empty`)
    for (const item of raw) {
      assert.ok(typeof item.id === 'string' && item.id.length > 0, `${file} missing id`)
      assert.ok(typeof item.name === 'string' && item.name.length > 0, `${file} missing name`)
      assert.ok(Array.isArray(item.aliases), `${file} aliases must be array`)
      assert.ok(typeof item.category === 'string' && item.category.length > 0, `${file} missing category`)
      assert.ok(typeof item.source === 'string' && item.source.length > 0, `${file} missing source`)
      assert.ok(item.verified !== undefined && item.verified !== '', `${file} missing verified`)
      assert.ok(typeof item.updatedAt === 'string' && item.updatedAt.length > 0, `${file} missing updatedAt`)
    }
  })
}

test('guides.json covers days 1 through 7', () => {
  const guides = JSON.parse(fs.readFileSync(path.join(dataDir, 'guides.json'), 'utf8'))
  const days = guides.map(g => g.day).sort((a, b) => a - b)
  assert.deepEqual(days, [1, 2, 3, 4, 5, 6, 7])
})

test('recipes.json contains unrecorded effect placeholder handling', () => {
  const recipes = JSON.parse(fs.readFileSync(path.join(dataDir, 'recipes.json'), 'utf8'))
  const unrecorded = recipes.find(r => r.effects.some(e => e.name === '效果未记录'))
  assert.ok(unrecorded, 'should include explicit 效果未记录 handling')
})
