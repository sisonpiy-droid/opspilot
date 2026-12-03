import { NextRequest, NextResponse } from 'next/server';
import {
  INDUSTRY_POLICY_TEMPLATES,
  applyIndustryPolicyTemplate,
  evaluateActionAgainstOrgPolicy,
  getOrgPolicyConfig,
  saveOrgPolicyConfig,
  type OrgPolicyDocument,
  type PolicyEvaluationInput,
} from '@/lib/agent/policyEngine';
import '@/lib/agent/v3Handlers';
import { resolvePrincipal } from '@/lib/platform/auth';
import { verifySameOriginRequest } from '@/lib/platform/crypto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const policy = await getOrgPolicyConfig(principal);
  return NextResponse.json({
    orgId: principal.orgId,
    orgName: principal.orgName,
    role: principal.role,
    configuredByCustomer: policy.configuredByCustomer,
    policy,
    templates: INDUSTRY_POLICY_TEMPLATES,
  });
}

export async function PUT(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  interface PolicyPutBody {
    policy?: Partial<OrgPolicyDocument>;
    note?: string;
  }
  let body: PolicyPutBody = {};
  try {
    body = (await req.json()) as PolicyPutBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body?.policy || typeof body.policy !== 'object') {
    return NextResponse.json({ error: 'Missing policy object.' }, { status: 400 });
  }

  try {
    const saved = await saveOrgPolicyConfig(principal, body.policy, body.note);
    return NextResponse.json({ policy: saved }, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Policy update failed.';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  interface PolicyPostBody {
    action?: 'apply_template' | 'evaluate_action';
    templateId?: string;
    companyName?: string;
    evaluation?: PolicyEvaluationInput;
  }
  let body: PolicyPostBody = {};

  try {
    body = (await req.json()) as PolicyPostBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    if (body?.action === 'apply_template') {
      if (!body.templateId) {
        return NextResponse.json({ error: 'templateId is required.' }, { status: 400 });
      }
      const policy = await applyIndustryPolicyTemplate(
        principal,
        body.templateId,
        body.companyName
      );
      return NextResponse.json({ policy }, { status: 200 });
    }

    if (body?.action === 'evaluate_action') {
      if (!body.evaluation?.actionType) {
        return NextResponse.json({ error: 'evaluation.actionType is required.' }, { status: 400 });
      }
      const policy = await getOrgPolicyConfig(principal);
      const decision = evaluateActionAgainstOrgPolicy(policy, body.evaluation);
      return NextResponse.json({ policyVersion: policy.policyVersion, decision }, { status: 200 });
    }

    return NextResponse.json(
      { error: 'Unknown action. Expected apply_template | evaluate_action.' },
      { status: 400 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Policy operation failed.';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
