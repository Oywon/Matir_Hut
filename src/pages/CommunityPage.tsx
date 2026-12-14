import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, CircleHelp, MessageSquare, Send, Users } from 'lucide-react'

type Api = <T>(path: string, init?: RequestInit) => Promise<T>

type Author = { id: string; name: string; role: string }
type Post = {
  id: string
  title: string
  body: string
  category: string
  district: string | null
  upazila: string | null
  crop: string | null
  author: Author
  comment_count: number
  created_at: string
}
type Comment = {
  id: string
  post_id: string
  body: string
  author: Author
  created_at: string
}

const CATEGORIES = [
  { value: 'general', label: 'সাধারণ আলোচনা' },
  { value: 'price', label: 'দাম নিয়ে আলোচনা' },
  { value: 'harvest', label: 'ফসল ও উৎপাদন' },
  { value: 'transport', label: 'পরিবহন ও বাজার' },
  { value: 'policy', label: 'নীতি ও পরামর্শ' },
]

const roleLabel: Record<string, string> = {
  farmer: 'কৃষক',
  buyer: 'ক্রেতা',
  moderator: 'মডারেটর',
  authority: 'কর্তৃপক্ষ',
  admin: 'অ্যাডমিন',
}

function categoryLabel(value: string): string {
  return CATEGORIES.find((item) => item.value === value)?.label ?? value
}

export function CommunityPage({ api }: { api: Api }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [category, setCategory] = useState('')
  const [openPostId, setOpenPostId] = useState<string | null>(null)
  const [replyBody, setReplyBody] = useState('')
  const [notice, setNotice] = useState('')

  const posts = useQuery({
    queryKey: ['discussion-posts', category],
    queryFn: () =>
      api<Post[]>(`/discussion/posts${category ? `?category=${encodeURIComponent(category)}` : ''}`),
    retry: false,
  })

  const createPost = useMutation({
    mutationFn: (values: Record<string, string>) =>
      api<Post>('/discussion/posts', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: async () => {
      setNotice('আপনার আলোচনা প্রকাশিত হয়েছে।')
      await queryClient.invalidateQueries({ queryKey: ['discussion-posts'] })
    },
    onError: (error) => setNotice(error instanceof Error ? error.message : 'আলোচনা প্রকাশ করা যায়নি'),
  })

  const thread = useQuery({
    queryKey: ['discussion-thread', openPostId],
    queryFn: () => api<{ post: Post; comments: Comment[] }>(`/discussion/posts/${encodeURIComponent(openPostId ?? '')}`),
    enabled: Boolean(openPostId),
  })

  const addComment = useMutation({
    mutationFn: (values: { postId: string; body: string }) =>
      api<Comment>(`/discussion/posts/${encodeURIComponent(values.postId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: values.body }),
      }),
    onSuccess: async () => {
      setReplyBody('')
      await queryClient.invalidateQueries({ queryKey: ['discussion-thread', openPostId] })
      await queryClient.invalidateQueries({ queryKey: ['discussion-posts'] })
    },
    onError: (error) => setNotice(error instanceof Error ? error.message : 'মন্তব্য যোগ করা যায়নি'),
  })

  function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form).entries()) as Record<string, string>
    createPost.mutate(values)
    form.reset()
  }

  function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = replyBody.trim()
    if (!body || !openPostId) return
    addComment.mutate({ postId: openPostId, body })
  }

  const signedIn = Boolean(sessionStorage.getItem('access_token'))

  return (
    <div className="app-shell">
      <main className="container market-main">
        <div className="page-kicker">
          <span className="eyebrow plain">কমিউনিটি</span>
          <span className="fresh-dot" /> সবার জন্য উন্মুক্ত আলোচনা
        </div>
        <div className="market-heading">
          <div>
            <h1>কমিউনিটি আলোচনা</h1>
            <p>
              কৃষক, ক্রেতা ও কর্মকর্তা সবাই এখানে প্রশ্ন করতে, অভিজ্ঞতা ভাগ করতে ও উত্তর দিতে পারেন।
            </p>
          </div>
          <span className="metric-note">
            <Users size={15} /> সব অংশীদারদের জন্য
          </span>
        </div>

        {notice && (
          <div className="notice-banner" role="status">
            <MessageSquare size={17} />
            {notice}
          </div>
        )}

        {!signedIn ? (
          <div className="state-card error-state">
            <CircleHelp size={22} />
            <div>
              <strong>আলোচনায় অংশ নিতে লগইন করুন</strong>
              <p>সবাই যাতে অংশ নিতে পারে, তাই আলোচনা করার জন্য একটি অ্যাকাউন্ট প্রয়োজন।</p>
              <Link className="button button-primary" to="/login">
                লগইন করুন <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        ) : (
          <section className="content-card">
            <div className="card-title-row">
              <div>
                <h2>নতুন আলোচনা শুরু করুন</h2>
                <p>প্রশ্ন, অভিজ্ঞতা বা পরামর্শ — সবাইকে উপকৃত করে এমনভাবে লিখুন।</p>
              </div>
              <MessageSquare size={19} />
            </div>
            <form className="form-stack compact-form" onSubmit={submitPost}>
              <label>
                শিরোনাম
                <input name="title" required minLength={3} maxLength={160} placeholder="যেমন: এই সপ্তাহে পেঁয়াজের দাম কমে গেছে" />
              </label>
              <label>
                বিস্তারিত
                <textarea name="body" required minLength={3} maxLength={4000} rows={3} placeholder="আপনার অভিজ্ঞতা লিখুন…" />
              </label>
              <div className="form-row">
                <label>
                  বিষয়
                  <select name="category" defaultValue="general">
                    {CATEGORIES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  ফসল (ঐচ্ছিক)
                  <input name="crop" maxLength={80} placeholder="onion" />
                </label>
              </div>
              <div className="form-row">
                <label>
                  জেলা (ঐচ্ছিক)
                  <input name="district" maxLength={80} placeholder="Faridpur" />
                </label>
                <label>
                  উপজেলা (ঐচ্ছিক)
                  <input name="upazila" maxLength={80} placeholder="Faridpur Sadar" />
                </label>
              </div>
              <button className="button button-primary" disabled={createPost.isPending}>
                {createPost.isPending ? 'প্রকাশ হচ্ছে…' : 'আলোচনা প্রকাশ করুন'} <Send size={16} />
              </button>
            </form>
          </section>
        )}

        <section className="content-card">
          <div className="card-title-row">
            <div>
              <h2>সব আলোচনা</h2>
              <p>সর্বশেষ আলোচনাগুলো</p>
            </div>
            <Users size={19} />
          </div>
          <div className="form-row">
            <label>
              বিষয় ফিল্টার
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">সব বিষয়</option>
                {CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {posts.isPending && <p>আলোচনা লোড হচ্ছে…</p>}
          {posts.isError && (
            <p role="alert">
              {posts.error.message}{' '}
              <button className="button button-outline button-small" onClick={() => navigate('/login')}>
                লগইন করুন
              </button>
            </p>
          )}
          {posts.data && !posts.data.length && (
            <p className="empty-note">এখনো কোনো আলোচনা নেই। প্রথম আলোচনাটি আপনিই শুরু করুন।</p>
          )}

          {posts.data?.map((post) => (
            <article className="review-item" key={post.id}>
              <strong>{post.title}</strong>
              <p>{post.body}</p>
              <small>
                {post.author.name} · {roleLabel[post.author.role] ?? post.author.role} ·{' '}
                {post.created_at.slice(0, 10)} · {categoryLabel(post.category)}
                {post.upazila ? ` · ${post.upazila}` : ''}
                {post.crop ? ` · ${post.crop}` : ''}
              </small>
              <div className="confirm-actions">
                <button
                  className="button button-outline button-small"
                  onClick={() => setOpenPostId(openPostId === post.id ? null : post.id)}
                >
                  <MessageSquare size={14} /> {post.comment_count}টি মন্তব্য
                </button>
              </div>

              {openPostId === post.id && (
                <div className="discussion-thread">
                  {thread.isPending && <p>মন্তব্য লোড হচ্ছে…</p>}
                  {thread.isError && <p role="alert">{thread.error.message}</p>}
                  {thread.data?.comments.map((comment) => (
                    <div className="discussion-comment" key={comment.id}>
                      <strong>
                        {comment.author.name}{' '}
                        <small>{roleLabel[comment.author.role] ?? comment.author.role}</small>
                      </strong>
                      <p>{comment.body}</p>
                      <small>{comment.created_at.slice(0, 10)}</small>
                    </div>
                  ))}
                  {thread.data && !thread.data.comments.length && (
                    <p className="empty-note">এখনো কোনো মন্তব্য নেই।</p>
                  )}
                  {signedIn && (
                    <form className="form-row" onSubmit={submitReply}>
                      <label>
                        আপনার মন্তব্য
                        <input
                          value={replyBody}
                          onChange={(event) => setReplyBody(event.target.value)}
                          required
                          maxLength={2000}
                          placeholder="মতামত দিন…"
                        />
                      </label>
                      <button className="button button-primary button-small" disabled={addComment.isPending}>
                        <Send size={14} /> পাঠান
                      </button>
                    </form>
                  )}
                </div>
              )}
            </article>
          ))}
        </section>
      </main>
    </div>
  )
}
