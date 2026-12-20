<script setup lang="ts">
// Only the original ports have permanent IDs. New settlements share a
// waterfront and fly the current harbour master's colours.
defineProps<{ port: string }>()
</script>

<template>
  <svg
    viewBox="0 0 360 156"
    aria-hidden="true"
    data-testid="quay-scene"
    class="pointer-events-none fill-sky-900 dark:fill-slate-950"
  >
    <!-- A low sun by day, a crescent and navigation stars by night. -->
    <circle
      cx="134"
      cy="71"
      r="58"
      class="fill-amber-100 dark:fill-sky-900"
    />
    <path
      d="M113 28A18 18 0 1 0 137 51A22 22 0 0 1 113 28Z"
      class="hidden fill-amber-100 dark:block"
    />
    <g
      stroke-linecap="round"
      fill="none"
    >
      <path
        d="M84 23V31M80 27H88M310 37V47M305 42H315M55 56V60M53 58H57M171 7V13M168 10H174"
        stroke-width="2"
        class="hidden stroke-sky-200 dark:block"
      />
      <path
        d="M38 43Q47 42 51 49Q54 41 62 40M74 32Q81 31 84 36Q88 29 94 30M94 51Q101 51 104 56Q106 50 113 49"
        stroke-width="2.5"
        class="stroke-sky-800 dark:hidden"
      />
    </g>
    <path
      d="M25 108L64 88L94 92L157 63L185 68L243 92L283 72L334 105Z"
      class="fill-sky-100 dark:fill-sky-800"
    />
    <path
      d="M15 110L42 97L70 101L99 89L156 100L212 74L245 83L303 90L347 112Z"
      class="fill-sky-200 dark:fill-sky-700"
    />
    <path
      d="M3 109Q76 105 145 109T357 110L315 118L341 122L269 132L295 136L171 152L68 139L114 134L22 123L59 117Z"
      class="fill-sky-300 dark:fill-sky-800"
    />
    <path d="M135 111L175 97L208 94L234 98L268 93L293 100L307 99L341 113Z" />

    <!-- Saltwick's salt pyramids and drying sheds. -->
    <g v-if="port === 'saltwick'">
      <path
        d="M211 102V61L237 42L263 61V102Z"
        class="fill-orange-100"
      />
      <path
        d="M211 61L237 42L263 61V102H237V61Z"
        class="fill-orange-200"
      />
      <path
        d="M202 63L236 36L274 63H263L236 46L213 63ZM254 59H281L296 76H254Z"
        class="fill-(--flag)"
      />
      <path
        d="M263 76H291V103H263Z"
        class="fill-orange-100"
      />
      <path d="M222 102V74H241V102ZM247 78H255V86H247ZM232 55H241V64H232Z" />
      <path
        d="M150 105L192 58L223 105ZM248 106L277 83L306 106Z"
        class="fill-white"
      />
      <path
        d="M192 58L223 105H188L198 89L188 82ZM277 83L306 106H275L282 98Z"
        class="fill-sky-100"
      />
      <path
        d="M172 99L191 79L183 95ZM251 105L273 86L264 105Z"
        class="fill-sky-200"
      />
    </g>

    <!-- A windmill behind the timber stacks at Gullhaven. -->
    <g v-else-if="port === 'gullhaven'">
      <path
        d="M204 102L216 48H242L254 102Z"
        fill="#fff7ed"
      />
      <path
        d="M228 102L233 48H242L254 102Z"
        class="fill-slate-300"
      />
      <path
        d="M210 50Q229 13 248 50ZM222 104V85Q229 77 236 85V104ZM219 68H225V75H219ZM233 68H239V75H233Z"
        class="fill-(--flag)"
      />
      <g
        v-for="angle in [0, 90, 180, 270]"
        :key="angle"
        :transform="`translate(229 48) rotate(${angle + 33})`"
      >
        <path d="M-1.6 0V-49H10V-13H1.6V0Z" />
        <path
          d="M2-46H8V-38H2ZM2-35H8V-27H2ZM2-24H8V-16H2Z"
          fill="#fff7ed"
        />
      </g>
      <circle
        cx="229"
        cy="48"
        r="5"
        class="fill-(--flag)"
      />
      <path
        d="M264 97L278 71L292 97ZM275 99L292 60L309 99Z"
        class="fill-teal-700"
      />
      <path
        d="M168 104H209V96H168ZM175 94H202V86H175ZM255 105H294V97H255Z"
        class="fill-amber-600"
      />
      <path
        d="M173 104V96M181 94V86M261 105V97"
        stroke="#fde68a"
        stroke-width="6"
      />
    </g>

    <!-- Iron railway viaduct across the moor. -->
    <g v-else-if="port === 'tidemoor'">
      <path
        d="M137 102Q185 55 223 87T321 102Z"
        class="fill-violet-300 dark:fill-violet-800"
      />
      <path d="M147 104V61H315V104H304V96A20 20 0 0 0 264 96V105H252V96A20 20 0 0 0 212 96V105H200V96A20 20 0 0 0 160 96V104Z" />
      <path
        d="M142 60H320V65H142ZM204 56V44H235V56ZM239 56V44H271V56Z"
        class="fill-(--flag)"
      />
      <path d="M163 54L168 44H172L170 35H179L177 44H187V34H201V55ZM167 55H270V60H167Z" />
      <path
        d="M170 29Q164 22 179 22T201 16T235 17Q218 17 208 25T170 29Z"
        class="fill-slate-300 dark:fill-slate-500"
      />
      <path
        d="M190 37H197V44H190ZM209 47H219V51H209ZM224 47H231V51H224ZM243 47H254V51H243ZM259 47H266V51H259Z"
        fill="#fde68a"
      />
    </g>

    <!-- The foundry and the loading crane at Brinmouth. -->
    <g v-else-if="port === 'brinmouth'">
      <path
        d="M230 80L234 33H245L251 80ZM267 80L271 19H282L286 80Z"
        class="fill-(--flag)"
      />
      <path
        d="M233 45H246L247 51H233ZM270 31H283L284 38H269Z"
        fill="#ffedd5"
      />
      <path d="M214 102V74L243 56V74L272 56V74L301 56V102Z" />
      <path
        d="M224 83H235V94H224ZM242 83H253V94H242ZM260 83H271V94H260ZM278 83H289V94H278Z"
        class="fill-orange-300 dark:fill-amber-400"
      />
      <path
        d="M184 102L191 62L141 38L144 32L208 58V70H198L205 102Z"
        class="fill-slate-600 dark:fill-slate-400"
      />
      <path
        d="M144 38V71M149 35L195 34L204 58"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      />
      <path
        d="M134 70H154V86H134Z"
        class="fill-amber-600"
      />
      <path
        d="M138 73L150 83M150 73L138 83"
        stroke="#fed7aa"
        stroke-width="2"
      />
    </g>

    <!-- The steep gables of Kelpford's fishing huts. -->
    <g v-else-if="port === 'kelpford'">
      <path
        d="M165 94L230 19L294 96Z"
        class="fill-sky-700 dark:fill-sky-600"
      />
      <path
        d="M204 49L230 19L263 59L237 45L233 54L222 43Z"
        fill="#f0f9ff"
      />
      <g
        v-for="x in [165, 208, 251]"
        :key="x"
        :transform="`translate(${x} 0)`"
      >
        <path
          d="M0 104V74L20 54L40 74V104Z"
          :fill="x === 208 ? '#fb923c' : 'var(--flag)'"
        />
        <path
          d="M-4 75L20 50L44 75"
          stroke="#fff7ed"
          stroke-width="4"
          fill="none"
        />
        <path
          d="M5 80H14V89H5ZM26 80H35V89H26ZM18 66H23V72H18Z"
          fill="#fef3c7"
        />
        <path d="M16 104V87H24V104Z" />
      </g>
    </g>

    <!-- Waterfall and forest above Foamwell. -->
    <g v-else-if="port === 'foamwell'">
      <path
        d="M170 100L192 51L233 45L253 59L283 55L308 107Z"
        class="fill-slate-500"
      />
      <path
        d="M170 100L192 51L218 55L204 84L196 80L195 100ZM255 104L268 69L283 55L308 107Z"
        class="fill-slate-600 dark:fill-slate-700"
      />
      <path
        d="M215 49H242Q239 85 255 112H207Q220 82 215 49Z"
        class="fill-sky-300"
      />
      <path
        d="M216 50Q219 93 210 110M238 51Q236 89 251 111M228 68L226 97"
        fill="none"
        stroke="#f0f9ff"
        stroke-width="4"
      />
      <path
        d="M193 114Q198 99 211 105Q223 95 233 106Q247 98 252 107Q265 106 269 114Z"
        fill="#f0f9ff"
      />
      <path
        d="M159 99L178 48L197 99ZM192 55L207 17L222 55ZM238 59L252 22L266 59ZM257 57L267 32L278 57ZM270 102L291 44L312 102Z"
        class="fill-(--flag)"
      />
      <path
        d="M149 105L163 72L177 105ZM183 103L196 61L209 103ZM285 104L303 66L321 104Z"
        class="fill-teal-900"
      />
    </g>

    <g v-else-if="port === 'farisle'">
      <path
        d="M146 106L185 74L219 81L235 70L272 87L301 91L327 108Z"
        class="fill-slate-600"
      />
      <BeaconTower transform="translate(22 -12)" />
    </g>

    <!-- Calmcove looks back at the capital across the bay. -->
    <g v-else-if="port === 'calmcove'">
      <path
        d="M153 104V77H172V60H192V81H272V68H289V85H304V105Z"
        class="fill-sky-700 dark:fill-sky-600"
      />
      <path
        d="M183 105V69H214V37H239V69H273V105Z"
        fill="#ffedd5"
      />
      <path
        d="M179 74L197 56H256L278 74ZM207 40L226 16L246 40Z"
        class="fill-(--flag)"
      />
      <path d="M220 51L226 45L232 51L226 57ZM220 105V91A7 7 0 0 1 234 91V105ZM192 80H200V94H192ZM252 80H260V94H252Z" />
      <path
        d="M226 24V6"
        stroke="currentColor"
        stroke-width="2"
      />
      <path
        d="M227 6L243 10L227 14Z"
        class="fill-(--flag)"
      />
    </g>

    <g v-else>
      <path
        d="M163 101V72L198 49L232 72V101ZM239 101V80L268 56L297 80V101Z"
        fill="#ffedd5"
      />
      <path
        d="M152 72L198 42L242 72ZM230 80L268 50L307 80ZM213 19L246 27L213 34Z"
        class="fill-(--flag)"
      />
      <path d="M212 55V17H215V55ZM180 102V78H199V102ZM207 78H220V89H207ZM247 86H259V96H247ZM271 86H283V96H271Z" />
    </g>

    <FishingBoat transform="translate(-20 -17) scale(1.2)" />
    <g
      stroke-width="2.5"
      stroke-linecap="round"
      fill="none"
    >
      <path
        d="M61 125H82M101 130H129M151 119H176M177 143H200M225 124H263M276 118H303M136 136H160"
        class="stroke-sky-50 dark:stroke-sky-400"
      />
      <path
        d="M92 124H109M164 131H182M191 118H203M212 136H238M273 128H286"
        class="stroke-sky-600 dark:stroke-sky-950"
      />
    </g>
  </svg>
</template>
