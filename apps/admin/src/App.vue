<script setup lang="ts">
import { ElTag } from 'element-plus'
import 'element-plus/es/components/tag/style/css'
</script>

<template>
  <main>
    <el-tag type="info" round>开发预览</el-tag>
    <h1>运营管理后台</h1>
    <p>福州站 · 企业审核、职位管理和会员运营功能待接入。</p>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f3f6fa;
  color: #162b43;
  font-family: system-ui, sans-serif;
}
main {
  max-width: 36rem;
  margin: 15vh auto;
  padding: 2rem;
  border-left: 4px solid #007e74;
  background: white;
}
p { color: #51647a; line-height: 1.8; }
</style>
