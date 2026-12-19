import { defineEventHandler } from 'h3'
import { requireTenant } from '#imports'

// Exercise the published route cache independently of the uncached quay.
export default defineEventHandler(event => ({ id: requireTenant(event).id, render: crypto.randomUUID() }))
