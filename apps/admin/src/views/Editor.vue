<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ElDrawer, ElMessage } from 'element-plus'
import { Check, X } from '@lucide/vue'
import {
  call,
  sections,
  keys,
  states,
  statusNames,
  workTypes,
  units,
  readOnly,
  stamp,
  userPhone,
  type Options,
  type Page,
  type Row,
} from '../core'
const props = defineProps<{ page: Page; initial: Row; options: Options; readonly: boolean }>()
const emit = defineEmits(['close', 'saved'])
const opts = props.options
const editing = !!props.initial.id
const form = reactive<Row>({
  name: '',
  city_id: opts.cities?.[0]?.id || '',
  area_id: null,
  company_id: '',
  category_id: '',
  parent_id: null,
  benefit_ids: [],
  role_ids: [],
  enabled: true,
  sort_order: 0,
  role: 'operator',
  pages: {},
  state: props.page === 'jobs' ? 'draft' : 'pending',
  work_type: 'full_time',
  salary_unit: 'negotiable',
  ...props.initial,
})
if (form.expires_at) {
  const d = new Date(form.expires_at)
  form.expires_at = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const choices = computed(() => opts.areas?.filter((a) => a.city_id === form.city_id && a.id !== form.id))
const busy = ref(false),
  error = ref('')
const title = (props.readonly ? '查看' : editing ? '编辑' : '新增') + sections[props.page].single
async function submit() {
  if (busy.value || props.readonly) return
  try {
    const data = { ...form }
    if (!data.password) delete data.password
    if (props.page === 'roles')
      data.pages = Object.fromEntries(Object.entries(form.pages).filter(([, v]) => !!v))
    if (props.page === 'jobs') {
      data.expires_at = form.expires_at ? new Date(form.expires_at).toISOString() : null
      if (data.experience_months === '') data.experience_months = null
      if (data.salary_unit === 'negotiable') data.salary_min = data.salary_max = null
    }
    busy.value = true
    error.value = ''
    const payload = props.page === 'users'
      ? { id: form.id, action: 'edit', name: form.name, login: form.login }
      : data
    await call('pages/' + props.page, payload)
    ElMessage.success('已保存')
    emit('saved')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <ElDrawer
    :model-value="true"
    :show-close="false"
    :close-on-click-modal="false"
    size="min(590px,100vw)"
    @close="emit('close')"
  >
    <template #header
      ><strong>{{ title }}</strong
      ><button aria-label="关闭" @click="emit('close')"><X /></button
    ></template>
    <form id="editor" @submit.prevent="submit">
      <fieldset :disabled="readonly || busy" class="fields">
        <label class="wide"
          >{{ page === 'users' ? '昵称' : page === 'staff' ? '管理员姓名' : sections[page].single + '名称' }} *<input
            v-model.trim="form.name"
            name="name"
            required
            :maxlength="
              page === 'companies'
                ? 160
                : page === 'jobs'
                  ? 120
                  : page === 'roles' || page === 'benefits'
                    ? 60
                    : 80
            "
            placeholder="请输入名称"
        /></label>
        <template v-if="page === 'users'">
          <label class="wide">登录用户名{{ initial.login ? ' *' : '' }}
            <input v-if="initial.login" v-model.trim="form.login" name="login" required
              minlength="3" maxlength="20" pattern="[a-zA-Z][a-zA-Z0-9_]{2,19}"
              title="字母开头，限 3 至 20 位字母、数字或下划线" autocomplete="off" />
            <input v-else disabled value="未设置" />
          </label>
          <p v-if="!readonly && initial.login" class="wide help">
            用户名以字母开头，可包含 3 至 20 位字母、数字或下划线，统一保存为小写。修改后用户需要重新登录。
          </p>
          <label>手机号码<input readonly :value="userPhone(initial)" /></label>
          <label>状态<input disabled :value="initial.enabled ? '已启用' : '已停用'" /></label>
          <label>注册时间<input disabled :value="stamp(initial.created_at)" /></label>
          <label>最近登录<input disabled :value="initial.last_login_at ? stamp(initial.last_login_at) : '尚未登录'" /></label>
          <label class="wide">用户编号<input readonly :value="initial.id" /></label>
        </template>
        <template v-if="page === 'roles'">
          <div class="wide help">
            同一账号可分配多个角色，按各页面最高权限生效。管理员账号和角色仅超级管理员可修改。
          </div>
          <div class="wide matrix">
            <div class="matrix-row">
              <strong>页面权限</strong><span>无权限</span><span>只读</span><span>管理</span>
            </div>
            <div v-for="p in keys.filter(key => key !== 'training')" :key="p" class="matrix-row">
              <span>{{ sections[p].title }}</span>
              <label v-for="(option, i) in ['', 'read', 'manage']" :key="i">
                <input
                  v-if="i !== 2 || !readOnly.includes(p)"
                  :checked="(form.pages[p] || '') === option"
                  type="radio"
                  :name="p"
                  :value="option"
                  :aria-label="sections[p].title + ['无权限', '只读', '管理'][i]"
                  @change="form.pages[p] = option"
                />
                <span v-else>—</span>
              </label>
            </div>
          </div>
        </template>
        <template v-if="page === 'staff'">
          <label
            >登录账号 *<input
              v-model.trim="form.login"
              name="login"
              maxlength="48"
              required
              autocomplete="off"
              placeholder="英文字母、数字等"
          /></label>
          <label
            >{{ editing ? '重设密码' : '初始密码 *'
            }}<input
              v-model="form.password"
              name="password"
              type="password"
              :required="!editing"
              minlength="10"
              maxlength="128"
              autocomplete="new-password"
              :placeholder="editing ? '留空则不修改' : '至少 10 位'"
          /></label>
          <div class="wide">
            <div class="label">分配角色 * · 可多选</div>
            <div class="check-list">
              <label v-for="r in opts.roles" :key="r.id"
                ><input v-model="form.role_ids" type="checkbox" :value="r.id" />{{ r.name
                }}{{ r.enabled ? '' : '（停用）' }}</label
              >
              <span v-if="readonly">{{ initial.roles.join('、') }}</span>
            </div>
          </div>
        </template>
        <template v-if="page === 'jobs'">
          <label
            >所属公司 *<select v-model="form.company_id" name="company" :disabled="editing" required>
              <option disabled value="">请选择公司</option>
              <option v-for="c in opts.companies" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.state === 'verified' ? '' : '（未认证）' }}
              </option>
            </select></label
          >
          <label
            >职位分类 *<select v-model="form.category_id" name="category" required>
              <option disabled value="">请选择分类</option>
              <option v-for="c in opts.categories" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.enabled ? '' : '（停用）' }}
              </option>
            </select></label
          >
          <p v-if="!readonly && (!opts.companies?.length || !opts.categories?.length)" class="wide help">
            发布岗位前，请先在「公司管理」添加公司，在「职位分类」添加分类。
          </p>
          <label
            >工作类型<select v-model="form.work_type">
              <option v-for="(label, v) in workTypes" :key="v" :value="v">{{ label }}</option>
            </select></label
          >
          <label
            >计薪方式<select v-model="form.salary_unit" name="unit">
              <option v-for="(label, v) in units" :key="v" :value="v">
                {{ v === 'negotiable' ? label : '按' + label }}
              </option>
            </select></label
          >
          <template v-if="form.salary_unit !== 'negotiable'">
            <label
              >最低薪资（元）*<input
                v-model.number="form.salary_min"
                type="number"
                min="0"
                step="0.01"
                required
            /></label>
            <label
              >最高薪资（元）*<input
                v-model.number="form.salary_max"
                type="number"
                :min="form.salary_min || 0"
                step="0.01"
                required
            /></label>
          </template>
          <label>学历要求<input v-model="form.education" maxlength="40" placeholder="不限" /></label>
          <label
            >工作经验（月）<input
              v-model.number="form.experience_months"
              min="0"
              max="1200"
              type="number"
              placeholder="不限"
          /></label>
          <div v-if="opts.benefits?.length" class="wide">
            <div class="label">岗位福利</div>
            <div class="check-list">
              <label v-for="b in opts.benefits" :key="b.id"
                ><input v-model="form.benefit_ids" type="checkbox" :value="b.id" />{{ b.name }}</label
              >
            </div>
          </div>
        </template>
        <template v-if="page === 'companies'">
          <label class="wide">统一社会信用代码<input v-model.trim="form.credit_code" maxlength="18" /></label>
          <label>所属行业<input v-model="form.industry" maxlength="80" /></label>
          <label>人员规模<input v-model="form.size_band" maxlength="40" placeholder="例如 20–99 人" /></label>
        </template>
        <template v-if="['companies', 'jobs', 'areas'].includes(page)">
          <label
            >城市 *<select v-model="form.city_id" required @change="form.parent_id = form.area_id = null">
              <option v-for="c in opts.cities" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select></label
          >
          <label v-if="page === 'areas'"
            >上级区县<select v-model="form.parent_id">
              <option :value="null">无（本级为区县）</option>
              <option v-for="a in choices?.filter((a) => a.level === 'district')" :key="a.id" :value="a.id">
                {{ a.name }}
              </option>
            </select></label
          >
          <template v-else>
            <label
              >区域<select v-model="form.area_id">
                <option :value="null">不限区域</option>
                <option v-for="a in choices" :key="a.id" :value="a.id">{{ a.name }}</option>
              </select></label
            >
            <label class="wide">详细地址<input v-model="form.address" maxlength="300" /></label>
          </template>
        </template>
        <label v-if="page === 'companies'" class="wide"
          >公司介绍<textarea v-model="form.intro" rows="5" maxlength="20000"></textarea>
        </label>
        <label v-if="page === 'jobs'" class="wide"
          >岗位描述 *<textarea
            v-model="form.description"
            name="description"
            rows="6"
            maxlength="30000"
            required
            placeholder="岗位职责与任职要求"
          ></textarea>
        </label>
        <label v-if="states[page]"
          >{{ page === 'jobs' ? '发布状态' : '认证状态'
          }}<select v-model="form.state" name="state">
            <option v-for="s in states[page]" :key="s" :value="s">{{ statusNames[s] }}</option>
          </select></label
        >
        <label v-if="page === 'jobs'"
          >截止时间<input v-model="form.expires_at" type="datetime-local"
        /></label>
        <p v-if="page === 'companies'" class="wide help">
          请核实企业资质后再选择「已认证」。未认证或停用公司的岗位不会在官网展示。
        </p>
        <label v-if="page === 'categories' || page === 'areas'"
          >{{ page === 'areas' ? '区划代码' : '分类代码' }} *<input
            v-model.trim="form.code"
            name="code"
            :maxlength="page === 'areas' ? 12 : 50"
            required
        /></label>
        <label v-if="page === 'categories'"
          >排序<input v-model.number="form.sort_order" type="number" min="0" max="999999" required
        /></label>
        <label v-if="['staff', 'roles', 'categories'].includes(page)" class="wide checkbox"
          ><input v-model="form.enabled" type="checkbox" name="enabled" />启用此{{
            sections[page].single
          }}</label
        >
      </fieldset>
    </form>
    <template #footer>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
      <div class="actions">
        <button class="secondary" @click="emit('close')">{{ readonly ? '关闭' : '取消' }}</button>
        <button v-if="!readonly" class="primary" :disabled="busy" type="submit" form="editor">
          <Check />{{ busy ? '保存中' : '保存' }}
        </button>
      </div>
    </template>
  </ElDrawer>
</template>
