import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, MonitorSmartphone, ShieldCheck, UserRound } from 'lucide-react'
import { api,accountId } from './session'
import { pending } from './offline'
import { language, t } from './i18n'
import './Account.css'

type Device = { id: string; device: string; current: boolean; last_seen: string }
type Profile = {
  handle: string; district_id: string; language: string; show_role: boolean; show_district: boolean
  verified_replies: boolean; delete_after: string | null; has_avatar: boolean; appealed: boolean
}
type Review = {
  id: string; handle: string; district: string; status: string; reviewed_by_me: boolean; second_review: boolean
}
type Member = { id: string; handle: string; role: string }
type Action = { path: string; method?: string; data?: object; exit?: boolean }
const outline = 'button button-outline button-small'
const primary = 'button button-primary'
const date = (iso: string) => new Date(iso).toLocaleString(language() + '-BD', {dateStyle:'medium', timeStyle:'short'})
function form(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return new FormData(event.currentTarget)
}

function useAction(leave?: () => void) {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({path, method = 'POST', data}: Action) => api(path, {
      method, body: data instanceof FormData ? data : JSON.stringify(data),
    }),
    onSuccess: async (_, action) => {
      if (action.exit) return leave?.()
      await cache.invalidateQueries()
    },
  })
}

function statusText(status?: string | null) {
  switch (status) {
    case 'approved': return t('account.approved')
    case 'rejected': return t('account.rejected')
    case 'suspended': return t('account.suspended')
    case 'info_requested': return t('account.info')
    default: return t('account.waiting')
  }
}

export function BuyerStatus({status}: {status?: string | null}) {
  const action = useAction()
  const me = useQuery({queryKey: ['profile'], queryFn: () => api<Profile>('/me')})
  return <section className="content-card account-note">
    <ShieldCheck aria-hidden="true"/>
    <h2>{statusText(status)}</h2>
    <p>{t('account.buyers')}</p>
    {(status === 'info_requested' || ((status === 'rejected' || status === 'suspended') && me.data && !me.data.appealed)) &&
      <button className={outline} disabled={action.isPending} onClick={() => action.mutate({path:'/me/buyer-appeal'})}>{t('account.appeal')}</button>}
    {action.error && <p role="alert">{action.error.message}</p>}
  </section>
}

function Portrait() {
  const {data} = useQuery({queryKey:['portrait'], queryFn:() => api<Blob>('/me/avatar')})
  const photo = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!data || !photo.current) return
    const url = URL.createObjectURL(data)
    photo.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [data])
  return data && <img ref={photo} width="64" height="64" alt={t('account.picture')}/>
}

export function Account({role, leave}: {role: string; leave: () => void}) {
  const [open, setOpen] = useState(role === 'consumer')
  const [review, setReview] = useState(false)
  const profile = useQuery({queryKey:['profile'], queryFn:() => api<Profile>('/me'), enabled:open})
  const devices = useQuery({queryKey:['devices'], queryFn:() => api<Device[]>('/auth/sessions'), enabled:open})
  const save = useAction(leave)
  const data = profile.data
  function update(e: FormEvent<HTMLFormElement>) {
    const fields = form(e)
    save.mutate({path:'/me', method:'PATCH', data:{
      handle: fields.get('handle'), language: language(), show_role: fields.has('show_role'),
      show_district:fields.has('show_district'), verified_replies:fields.has('verified_replies'),
    }})
  }
  return <>
    <div className="account-bar">
      <button className={outline} aria-expanded={open} onClick={() => setOpen(!open)}>
        <UserRound size={17}/>{t('account.title')}<ChevronDown size={16}/>
      </button>
      {['admin','moderator'].includes(role) && <button className={outline} aria-expanded={review} onClick={() => setReview(!review)}>
        <ShieldCheck size={17}/>{t('account.review')}
      </button>}
    </div>
    {review && <Approvals admin={role === 'admin'}/>}
    {open && <section className="account-panel content-card">
      {(profile.isPending || devices.isPending) && <p role="status">{t('workspace.loading')}</p>}
      {(profile.error || devices.error) && <p role="alert">{profile.error?.message || devices.error?.message}</p>}
      {data && <div className="account-columns">
        <div>
          <h2>{t('account.profile')}</h2>
          <form className="form-stack" onSubmit={update}>
            <label>{t('account.handle')}<input name="handle" defaultValue={data.handle} minLength={3} maxLength={24} required/></label>
            <p>{t('account.handleHelp')}</p>
            <label className="check"><input type="checkbox" name="show_role" defaultChecked={data.show_role}/>{t('account.showRole')}</label>
            <label className="check"><input type="checkbox" name="show_district" defaultChecked={data.show_district}/>{t('account.showDistrict')} · {data.district_id}</label>
            <label className="check"><input type="checkbox" name="verified_replies" defaultChecked={data.verified_replies}/>{t('account.replies')}</label>
            <button className={primary} disabled={save.isPending}>{t('account.save')}</button>
          </form>
          <form className="form-stack photo-form" onSubmit={e => save.mutate({path:'/me/avatar',data:form(e)})}>
            {data.has_avatar && <Portrait/>}
            <label>{t('account.picture')}<input type="file" name="file" accept="image/png,image/jpeg,image/webp" required/></label>
            <button className={outline} disabled={save.isPending}>{t('account.upload')}</button>
          </form>
        </div>
        <div>
          <h2>{t('account.devices')}</h2>
          {devices.data?.map(device => <div className="device-row" key={device.id}>
            <MonitorSmartphone size={19}/>
            <div><strong>{device.device}</strong><small>{date(device.last_seen)}</small></div>
            {device.current ? <span>{t('account.current')}</span> :
              <button className={outline} disabled={save.isPending} onClick={() => save.mutate({method:'DELETE',path:'/auth/sessions/'+device.id})}>{t('dashboard.logout')}</button>}
          </div>)}
          <button className={outline} disabled={save.isPending} onClick={async() => {if(!(await pending(accountId()).catch(()=>[])).length || confirm(t('offline.warn')))save.mutate({path:'/auth/logout-all',exit:true})}}>{t('account.logoutAll')}</button>
          <details className="danger" open={!!data.delete_after}>
            <summary>{t('account.delete')}</summary>
            <p>{t('account.grace')}</p>
            {data.delete_after ? <>
              <p>{t('account.scheduled')} {date(data.delete_after)}</p>
              <button className={outline} disabled={save.isPending} onClick={() => save.mutate({method:'DELETE',path:'/me/delete-request'})}>{t('account.cancel')}</button>
            </> : <form className="form-stack" onSubmit={e => {
              const fields = form(e)
              e.currentTarget.reset()
              save.mutate({path:'/me/delete-request',data:Object.fromEntries(fields)})
            }}>
              <label>{t('auth.password')}<input type="password" name="password" autoComplete="current-password" required/></label>
              <button className={outline} disabled={save.isPending}>{t('account.request')}</button>
            </form>}
          </details>
        </div>
      </div>}
      {save.error && <p role="alert">{save.error.message}</p>}
      {save.isSuccess && <p role="status">{t('account.saved')}</p>}
    </section>}
  </>
}

function Approvals({admin}: {admin:boolean}) {
  const queue = '/moderation/buyer-approvals'
  const reviews = useQuery({queryKey:['reviews'],queryFn:() => api<Review[]>(queue)})
  const users = useQuery({queryKey:['members'],queryFn:() => api<Member[]>('/admin/users'), enabled:admin})
  const save = useAction()
  const eligible = users.data?.filter(u => ['consumer','authority','moderator'].includes(u.role))
  return <section className="content-card account-panel">
    <h2>{t('account.review')}</h2>
    {reviews.isPending && <p role="status">{t('workspace.loading')}</p>}
    {reviews.data?.length === 0 && <p>{t('workspace.none')}</p>}
    {reviews.data?.map(u => <form key={u.id + u.status} className="form-stack review-form" onSubmit={e =>
      save.mutate({path:queue+'/'+u.id+'/decision',data:Object.fromEntries(form(e))})}>
      <strong>{u.handle} · {u.district}<br/>{statusText(u.status)}</strong>
      {u.second_review && <p>{t('account.second')}</p>}
      {!u.reviewed_by_me && ['approved','pending'].includes(u.status) && <>
        <label>{t('workspace.decision')}<select name="decision" required defaultValue="">
          <option disabled value="">{t('account.choose')}</option>
          {u.status === 'approved' ? <option value="suspend">{t('account.suspend')}</option> : <>
            <option value="approve">{t('account.approve')}</option>
            <option value="reject">{t('workspace.reject')}</option>
            <option value="request_info">{t('account.ask')}</option>
          </>}
        </select></label>
        <label>{t('account.reason')}<select name="reason" required defaultValue="">
          <option disabled value="">{t('account.choose')}</option>
          <option value="market_check">{t('account.checked')}</option>
          <option value="missing_details">{t('account.missing')}</option>
          <option value="incorrect_details">{t('account.incorrect')}</option>
        </select></label>
        <button className={outline} disabled={save.isPending}>{t('account.save')}</button>
      </>}
    </form>)}
    {admin && !!eligible?.length && <form className="form-stack review-form" onSubmit={e => {
      const fields = form(e)
      save.mutate({path:'/admin/users/'+fields.get('id')+'/role',data:{role:fields.get('role')}})
    }}>
      <label>{t('account.staff')}<select name="id" required defaultValue=""><option value="" disabled>{t('account.choose')}</option>
        {eligible.map(u => <option value={u.id} key={u.id}>{u.handle} · {u.role}</option>)}</select></label>
      <label>{t('account.assign')}<select name="role" required defaultValue=""><option disabled value="">{t('account.choose')}</option>
        <option value="moderator">{t('account.moderator')}</option><option value="authority">{t('account.authority')}</option>
      </select></label>
      <button className={outline} disabled={save.isPending}>{t('account.save')}</button>
    </form>}
    {(save.error || reviews.error || users.error) && <p role="alert">{save.error?.message || reviews.error?.message || users.error?.message}</p>}
    {save.isSuccess && <p role="status">{t('account.saved')}</p>}
  </section>
}
