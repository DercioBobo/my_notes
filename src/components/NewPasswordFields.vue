<script setup lang="ts">
import { ref } from 'vue'
import { Eye, EyeOff } from '@lucide/vue'
import { PASSWORD_MIN } from '@/stores/auth'

const password = defineModel<string>('password', { required: true })
const repeat = defineModel<string>('repeat', { required: true })
const props = withDefaults(defineProps<{ idPrefix?: string }>(), { idPrefix: 'new' })
const show = ref(false)
</script>

<template>
  <div>
    <label class="mb-1.5 block text-[13px] font-medium text-muted" :for="`${props.idPrefix}-password`"
      >New password</label
    >
    <div class="relative mb-4">
      <input
        :id="`${props.idPrefix}-password`"
        v-model="password"
        :type="show ? 'text' : 'password'"
        autocomplete="new-password"
        :minlength="PASSWORD_MIN"
        required
        class="field pr-11"
        :aria-describedby="`${props.idPrefix}-hint`"
      />
      <button
        type="button"
        class="icon-btn absolute top-1/2 right-1 size-9 -translate-y-1/2"
        :aria-label="show ? 'Hide passwords' : 'Show passwords'"
        :aria-pressed="show"
        @click="show = !show"
      >
        <EyeOff v-if="show" :size="17" />
        <Eye v-else :size="17" />
      </button>
    </div>
    <label class="mb-1.5 block text-[13px] font-medium text-muted" :for="`${props.idPrefix}-repeat`"
      >Repeat new password</label
    >
    <input
      :id="`${props.idPrefix}-repeat`"
      v-model="repeat"
      :type="show ? 'text' : 'password'"
      autocomplete="new-password"
      required
      class="field"
    />
    <p :id="`${props.idPrefix}-hint`" class="mt-1.5 text-[12px] text-faint">
      At least {{ PASSWORD_MIN }} characters.
    </p>
  </div>
</template>
