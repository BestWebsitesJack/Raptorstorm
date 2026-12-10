import { useClientCtx } from './context'
import { channelStatus } from '../../lib/clientData'
import { Mock, PCard, PGbp, PSig, PSocial, PWeb } from '../../components/Previews'

export default function Channels() {
  const { data } = useClientCtx()
  const b = data.kit, c = data.client
  const st = (k: string) => channelStatus(k, data).l
  return (
    <>
      <div className="head"><div><h1>Everywhere you show up</h1><p>Each preview is drawn from your current brand kit. When something is off, it is flagged here and your team is told.</p></div></div>
      <div className="prevgrid">
        <Mock title="Website" sub={st('web')}><PWeb b={b} client={c} /></Mock>
        <Mock title="Google Business Profile" sub={st('gbp')}><PGbp b={b} client={c} checks={data.checks} /></Mock>
        <Mock title="Facebook & Instagram" sub={st('social')}><PSocial b={b} checks={data.checks} /></Mock>
        <Mock title="Email signature" sub={st('email')}><PSig b={b} client={c} /></Mock>
        <Mock title="Business cards" sub={st('print')}><PCard b={b} client={c} /></Mock>
      </div>
    </>
  )
}
