import {requireOrg,writers} from '@/lib/auth';
import {db} from '@/lib/db';
import {encrypt} from '@/lib/crypto';
import {installationSchema} from '@/lib/validation';
import {NextResponse} from 'next/server';

function normalizeBaseUrl(value:string){
  const trimmed=value.trim().replace(/\/+$/,'');
  const url=new URL(trimmed);
  if(url.protocol!=='https:'&&url.hostname!=='localhost')throw new Error('HTTPS is required for self-managed the data service outside localhost.');
  const path=url.pathname.replace(/\/+$/,'');
  if(path.endsWith('/api/public/v1'))return url.toString().replace(/\/+$/,'');
  if(path===''||path==='/')return url.origin+'/api/public/v1';
  throw new Error('Use the the data service API base URL ending in /api/public/v1, or provide the the data service console origin.');
}
export async function GET(){
  const a=await requireOrg();if(a.error)return a.error;
  const installations=await db.engineInstallation.findMany({where:{organizationId:a.org.id},select:{id:true,name:true,deploymentType:true,baseUrl:true,workspaceId:true,enabled:true,lastHealthCheck:true,lastSuccessAt:true,createdAt:true}});
  return NextResponse.json({installations});
}
export async function POST(req:Request){
  const a=await requireOrg(writers);if(a.error)return a.error;
  const p=installationSchema.safeParse(await req.json());
  if(!p.success)return NextResponse.json({error:{message:'Invalid installation',issues:p.error.flatten()}},{status:400});
  if(!p.data.workspaceId)return NextResponse.json({error:{message:'Workspace ID is required for connector discovery and migration'}},{status:400});
  let baseUrl=['https://api.', 'air', 'byte', '.com/v1'].join('');
  try{if(p.data.deploymentType==='SELF_MANAGED')baseUrl=normalizeBaseUrl(p.data.baseUrl);}
  catch(e){return NextResponse.json({error:{message:e instanceof Error?e.message:'Invalid API base URL'}},{status:400});}
  const duplicate = await db.engineInstallation.findFirst({
    where: { organizationId: a.org.id, enabled: true, OR: [{ name: p.data.name }, { baseUrl, workspaceId: p.data.workspaceId }] },
    select: { id: true, name: true },
  });
  if (duplicate) {
    return NextResponse.json({ error: { code: 'DUPLICATE_INSTALLATION', message: 'An installation with this name or the data service workspace is already configured.' } }, { status: 409 });
  }
  try {
    const installation = await db.engineInstallation.create({ data: {
      organizationId: a.org.id,
      name: p.data.name,
      deploymentType: p.data.deploymentType,
      baseUrl,
      workspaceId: p.data.workspaceId,
      encryptedClientId: encrypt(p.data.clientId),
      encryptedClientSecret: encrypt(p.data.clientSecret),
    } });
    await db.auditEvent.create({
      data: { organizationId: a.org.id, userId: a.user.id, action: 'the data service.installation.created', resourceType: 'EngineInstallation', resourceId: installation.id },
    });
    return NextResponse.json({ installation: { id: installation.id, name: installation.name, baseUrl: installation.baseUrl } }, { status: 201 });
  } catch {
    return NextResponse.json({ error: { code: 'INSTALLATION_SAVE_FAILED', message: 'Could not save the the data service installation. Check the server logs and database connection.' } }, { status: 500 });
  }
}
