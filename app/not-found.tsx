import { Top } from '../components/Top.tsx'

export default function NotFound() {
  return <><Top home={false} />
    <main className="shared">
      <h1>This page isn’t here</h1>
      <p className="lead">The link may be incomplete, or the person who shared it may have turned it off.</p>
    </main></>
}
