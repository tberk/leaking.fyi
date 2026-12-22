<script setup lang="ts">
defineProps<{ saltwick: string | null }>()
const paused = defineModel<boolean>('paused', { required: true })
</script>

<template>
  <div class="hero">
    <div
      class="panorama"
      aria-hidden="true"
    >
      <img
        src="/art/schooner.webp"
        alt=""
        width="2172"
        height="724"
        fetchpriority="high"
      >
      <svg
        class="flight"
        viewBox="0 0 160 90"
        fill="#173f50"
      >
        <path d="M5 22q16-2 23 7 6-14 28-14-23 6-27 21Q19 25 5 22" />
        <path d="M65 52q14-5 24 2 6-9 22-10-15 5-21 16-9-8-25-8" />
        <path d="M114 9q13 0 18 5 7-8 22-7-13 3-22 12-6-7-18-10" />
      </svg>
      <span
        v-for="i in 28"
        :key="i"
        class="glint"
        :style="{ left: (i * 37 % 100) + '%', bottom: (2 + i * 7 % 9) + '%', animationDelay: -i * .53 + 's' }"
      />
    </div>

    <UContainer class="sea-width introduction">
      <a
        :href="docsUrl('/')"
        class="module-link"
      >
        Nuxt Tenancy example
        <UIcon name="i-lucide-arrow-up-right" />
      </a>
      <h1>One app. <em>Many ports.</em></h1>
      <p>
        Each port is a tenant with its own market.<br>
        Buy cargo, sail to another port and sell it.
      </p>
      <div class="actions">
        <NuxtLink to="/how-it-works">
          <UIcon name="i-lucide-book-open" />
          Take the tour
        </NuxtLink>
        <a
          v-if="saltwick"
          :href="saltwick"
        >
          <UIcon name="i-lucide-sailboat" />
          Play at Saltwick
        </a>
      </div>
    </UContainer>

    <button
      type="button"
      class="motion-control motion-reduce:hidden"
      :aria-label="paused ? 'Resume animations' : 'Pause animations'"
      @click="paused = !paused"
    >
      <UIcon :name="paused ? 'i-lucide-play' : 'i-lucide-pause'" />
    </button>
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background: #ffedc8;
  color: var(--navy);
}

.panorama, .panorama img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
}

.introduction {
  padding-top: clamp(2.6rem, 4vw, 5rem);
  padding-bottom: max(7vw, 5rem);
  min-height: 34vw;
}

.module-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  margin-bottom: 0.9rem;
  color: #075969;
  font-weight: 750;
  font-size: 0.9rem;
}

.module-link:hover { text-decoration: underline; }

h1 {
  font-size: min(5.85vw, 5.65rem);
  line-height: 0.99;
  font-weight: 670;
  letter-spacing: -0.025em;
  word-spacing: 0.045em;
  animation: arrive 700ms both;
}

em {
  display: block;
  color: #07626b;
  font-weight: 580;
}

p {
  margin-block: 1.3em 1.45em;
  font-size: clamp(1rem, 1.34vw, 1.28rem);
  font-weight: 480;
  line-height: 1.52;
  animation: arrive 700ms 80ms both;
}

.actions {
  display: flex;
  gap: 0.875rem;
  animation: arrive 700ms 150ms both;
}

.actions a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6em;
  padding: 0.88em 1.4em;
  font-size: clamp(0.94rem, 1.18vw, 1.14rem);
  font-weight: 680;
  border: 1.5px solid var(--navy);
  border-radius: 0.65rem;
  background: #fff9e8d9;
  transition: transform 200ms, box-shadow 200ms, background 200ms;
}

.actions span { width: 1.28em; height: 1.28em; }
.actions a:first-child { color: var(--paper); background: var(--navy); }
.actions a:hover { transform: translateY(-3px); box-shadow: 0 5px 0 #09273830; background: var(--paper); }
.actions a:first-child:hover { background: #075969; }
.actions a:active { transform: translateY(0); }
.actions a:focus-visible { outline-color: var(--navy); }

.motion-control {
  position: absolute;
  right: 2%;
  bottom: 1.25rem;
  padding: 0.55rem;
  font-size: 1rem;
  line-height: 0;
  color: white;
  background: #102f44b8;
  border-radius: 50%;
  border: 1px solid #fff9;
}

.motion-control:hover { background: var(--navy); }
.motion-control:focus-visible { outline-color: white; }

.flight {
  position: absolute;
  width: 8%;
  left: 40%;
  top: 13%;
  animation: glide 12s ease-in-out infinite alternate;
}

.glint {
  position: absolute;
  width: clamp(9px, 1.2vw, 24px);
  aspect-ratio: 1;
  background: #fffdeb;
  clip-path: polygon(50% 0,58% 42%,100% 50%,58% 58%,50% 100%,42% 58%,0 50%,42% 42%);
  opacity: 0;
  animation: glimmer 3.8s infinite;
}

.flight path {
  transform-box: fill-box;
  transform-origin: bottom;
  animation: flap 3.2s ease-in-out infinite;
}

.flight path:nth-child(2) { animation-delay: -1s; }
.flight path:nth-child(3) { animation-delay: -2.5s; }
.flight, .flight path, .glint { animation-play-state: var(--motion, running); }

@keyframes flap {
  0%, 40%, 70%, 100% { transform: scaleY(1); }
  55%, 85% { transform: scaleY(.42); }
}

@keyframes arrive {
  from { opacity: 0; transform: translateY(14px); }
}

@keyframes glide {
  0% { transform: translate(-20%, 15%) rotate(5deg); }
  45% { transform: translate(20%, -16%) rotate(-7deg); }
  100% { transform: translate(65%, 18%) rotate(6deg); }
}

@keyframes glimmer {
  0%, 28%, 100% { opacity: 0; transform: scale(0.2); }
  12% { opacity: 1; transform: scale(1.1); }
}

@media (width > 1600px) {
  .introduction { display: flex; flex-direction: column; justify-content: center; padding-left: 0; }
}

@media (760px <= width < 1040px) {
  .introduction { padding: 2.4rem 1.75rem 4.5rem; }
  p { font-size: 1.55vw; }
  .actions { gap: 0.6rem; }
  .actions a { font-size: 1.7vw; padding: 0.85em 1.1em; }
}

@media (width < 760px) {
  .hero { display: flex; flex-direction: column-reverse; }
  .panorama { position: relative; height: 55vw; }
  .panorama img {
    width: 165%;
    max-width: none;
    left: auto;
    mask-image: linear-gradient(transparent, black 12%);
  }
  .introduction { padding: 2rem 0.9rem 0; text-align: center; }
  h1 { font-size: min(12.6vw, 4.5rem); }
  p { font-size: clamp(0.88rem, 3.8vw, 1.1rem); margin-block: 1em 1.2em; text-wrap: balance; }
  .actions { justify-content: center; gap: 0.5rem; margin-bottom: 0.5rem; }
  .actions a { font-size: clamp(0.8rem, 3.65vw, 1rem); padding: 0.85em 0.7em; gap: 0.35em; min-height: 44px; }
  .flight { width: 14%; left: 9%; top: 20%; }
  .motion-control { bottom: 0.65rem; }
}
</style>
