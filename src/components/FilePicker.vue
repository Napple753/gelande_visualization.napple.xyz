<script setup lang="ts">
  const emit = defineEmits<{ pick: [files: File[]] }>();

  function onChange(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = ''; // 同じファイルをもう一度選べるようにする
    if (files.length) emit('pick', files);
  }
</script>

<template>
  <!-- accept は付けない。iOS は .gpx の種類を知らず、付けると選べなくなる。 -->
  <label>
    <input type="file" multiple @change="onChange" />
    <slot />
  </label>
</template>

<style scoped>
  label {
    position: relative;
    cursor: pointer;
  }
  label:focus-within {
    outline: 2px solid var(--interactive-outline);
    outline-offset: 2px;
  }
  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
</style>
