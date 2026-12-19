import {PlaceCoordinates,nominatimGeocoder} from './place-coordinates.js';
import {TutorOnboardingDrafts,TutorOnboardingDraftsController} from './tutor-onboarding-drafts.js';
import {TutorReputationService,TutorReputationController} from './tutor-reputation.js';
import {SavedTutorsService,SavedTutorsController} from './saved-tutors.js';
import {TutorPresenceService,TutorPresenceController} from './tutor-presence.js';
import {PublicTutors,PublicTutorsController} from './public-tutors.js';
import {AdminService} from './admin.js';
import {AdminController} from './admin-controller.js';
import {CouponsService} from './coupons.js';
import {CouponsController} from './coupons-controller.js';
import {Operations} from './operations.js';
import {workerNames} from './operations-monitor.js';
import {OperationsController} from './operations-controller.js';
import {MarketplaceMetrics} from './marketplace-metrics.js';
import {MarketplaceMetricsController} from './marketplace-metrics-controller.js';
import {PublicPages} from './public-pages.js';
import {PublicPagesController} from './public-pages-controller.js';
import {PrivacyService} from './privacy.js';
import {PrivacyController} from './privacy-controller.js';
import {SupportService} from './support.js';
import {SupportController} from './support-controller.js';
import {FeedbackService} from './feedback.js';
import {FeedbackController} from './feedback-controller.js';
import {AssistedOnboardingService} from './tutor-onboarding-assist.js';
import {GoogleSignIn} from './google-auth.js';
import {GoogleSignInController} from './google-auth-controller.js';
import {AssistedOnboardingController} from './tutor-onboarding-assist-controller.js';
import {CommunityService} from './community.js';
import {CommunityRealtime} from './community-realtime.js';
import {CommunityController} from './community-controller.js';
import {ReviewsService} from './reviews.js';
import {ReviewsController} from './reviews-controller.js';
import {ReviewPublication} from './review-publication.js';
import {NotificationStaffController} from './notification-staff-controller.js';
import {NotificationsService} from './notifications.js';
import {NotificationsController} from './notifications-controller.js';
import type {NotificationDelivery} from './notification-delivery.js';
import {SettlementReconciliation} from './settlement-reconciliation.js';
import {SettlementController} from './settlement-controller.js';
import {ReconciliationService} from './reconciliation.js';
import {ReconciliationController} from './reconciliation-controller.js';
import {FinancialEvents} from './financial-events.js';
import {FinanceService} from './finance.js';
import {FinanceController} from './finance-controller.js';
import "reflect-metadata";
import { Body, Catch, Controller, Delete, Get, HttpCode, HttpException, Inject, Module, Param, Patch, Post, Req, Res, type ArgumentsHost, type ExceptionFilter, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { raw, json, type Request, type Response } from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { RegistrationSchema, LoginSchema, VerificationSchema, RecoverySchema, PasswordResetSchema, RolesSchema, AccountModeSchema } from "@tutoring/contracts";
import { z } from "zod";
import { AuthService } from "./auth.js";
import { sessionCookieName, type Config } from "./config.js";
import { Database } from "./database.js";
import { ApiProblem } from "./errors.js";
import {StaffService} from './staff.js';
import {StaffController} from './staff-controller.js';
import {LearnersService} from './learners.js';
import {LearnersController} from './learners-controller.js';
import {guardianVerifier,type GuardianVerifier} from './guardian-verifier.js';
import {CatalogueService} from './catalogue.js';
import {CatalogueController} from './catalogue-controller.js';
import {TutorsService} from './tutors.js';
import {TutorsController} from './tutors-controller.js';
import {evidenceScanner,type EvidenceScanner} from './evidence-scanner.js';
import {ListingsService} from './listings.js';
import {ListingsController} from './listings-controller.js';
import {DiscoveryService} from './discovery.js';
import {DiscoveryController} from './discovery-controller.js';
import {AvailabilityService} from './availability.js';
import {AvailabilityController} from './availability-controller.js';
import {ContactRequestsService} from './contact-requests.js';
import {ContactRequestsController} from './contact-requests-controller.js';
import {ConnectionsService} from './connections.js';
import {ConnectionsController} from './connections-controller.js';
import {TutorPhotosService} from './tutor-photos.js';
import {TutorPhotosController} from './tutor-photos-controller.js';
import {ChatService} from './chat.js';
import {ChatController} from './chat-controller.js';
import {ChatRealtime} from './chat-realtime.js';
import {ClassesService} from './classes.js';
import {ClassesController} from './classes-controller.js';
import {SafetyService} from './safety.js';
import {SafetyController} from './safety-controller.js';
import {RefundsService} from './refunds.js';
import {RefundsController} from './refunds-controller.js';
import {supportsRefunds} from './payment-provider.js';
import {PaidAccess} from './paid-access.js';
import {PaymentEvents} from './payment-events.js';
import {PaymentsService} from './payments.js';
import {PaymentsController} from './payments-controller.js';
import {RazorpayProvider,type PaymentProvider} from './payment-provider.js';

const CONFIG = "AUTH_CONFIG";
type AuthRequest = Request & { correlationId: string };
const peer = (request: Request) => request.ip || "unknown";
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiProblem(400,"VALIDATION_ERROR","Please check the form fields.",z.flattenError(result.error).fieldErrors as Record<string,string[]>);
  return result.data;
}
function sessionToken(request: Request, config: Config): string | undefined {
  const name = sessionCookieName(config);
  const matches = (request.headers.cookie || "").split(";").map(value=>value.trim()).filter(value=>value.startsWith(name+"="));
  if (matches.length !== 1) return undefined;
  return matches[0].slice(name.length+1);
}
@Catch()
class ProblemsFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<AuthRequest>();
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : (error as {status?:number})?.status || 500;
    let body: Record<string,unknown> = {code:"INTERNAL_ERROR",message:"Unable to complete the request."};
    if (error instanceof ApiProblem) body = error.getResponse() as Record<string,unknown>;
    else if (status===404) body={code:"NOT_FOUND",message:"Not found."};
    else if (status===400) body={code:"INVALID_REQUEST",message:"Invalid request body."};
    else if (status===413) body={code:"REQUEST_TOO_LARGE",message:"Request body is too large."};
    if (status>=500) console.error("Request failed; correlation "+request.correlationId);
    if (status===429) response.setHeader("Retry-After","900");
    response.status(status).json({...body,correlation_id:request.correlationId || randomUUID()});
  }
}
@Controller("v1")
class AccountController {
  constructor(@Inject(AuthService) private readonly auth: AuthService,@Inject(CONFIG) private readonly config: Config,@Inject(Database) private readonly database: Database) {}
  @Get("health")
  async health() {
    await this.database.pool.query("SELECT 1");
    if(this.config.mode==='production'){
      const fresh=(await this.database.pool.query("SELECT EXISTS(SELECT 1 FROM operations_monitor_checkpoint WHERE singleton AND checked_at BETWEEN now()-interval '2 minutes' AND now()+interval '5 minutes') AND NOT EXISTS(SELECT 1 FROM unnest($1::text[]) AS required(name) WHERE NOT EXISTS(SELECT 1 FROM operations_worker_health h WHERE h.name=required.name AND h.last_success_at BETWEEN now()-interval '2 minutes' AND now()+interval '5 minutes')) AS ready",[[...workerNames]])).rows[0]?.ready;
      if(!fresh)throw new ApiProblem(503,'PLATFORM_UNAVAILABLE','The platform is temporarily unavailable.');
    }
    return {status:"ok"};
  }
  @Post("auth/registrations")
  @HttpCode(202)
  register(@Body() body: unknown,@Req() request: AuthRequest) {
    return this.auth.register(parse(RegistrationSchema,body),peer(request),request.correlationId);
  }
  @Post("auth/verifications")
  @HttpCode(200)
  verify(@Body() body: unknown,@Req() request: AuthRequest) {
    return this.auth.verify(parse(VerificationSchema,body).token,peer(request),request.correlationId);
  }
  @Post("auth/verification-emails")
  @HttpCode(202)
  resend(@Body() body: unknown,@Req() request: AuthRequest) {
    const input=parse(z.object({email:RegistrationSchema.shape.email}).strict(),body);
    return this.auth.resend(input.email,peer(request));
  }
  @Post("auth/sessions")
  @HttpCode(200)
  async login(@Body() body: unknown,@Req() request: AuthRequest,@Res({passthrough:true}) response: Response) {
    const result = await this.auth.login(parse(LoginSchema,body),peer(request),request.correlationId);
    response.cookie(sessionCookieName(this.config),result.token,{
      httpOnly:true,secure:this.config.mode==="production",sameSite:"lax",path:"/",
      expires:result.expires,
    });
    return {user:result.user};
  }
  @Get("me")
  async me(@Req() request: AuthRequest) { return {user:await this.auth.account(sessionToken(request,this.config))}; }
  // ADR0024: the site's session check. A visitor gets 200 with no account instead of a 401.
  @Get("auth/session")
  async session(@Req() request: AuthRequest) { return {user:await this.auth.session(sessionToken(request,this.config))}; }
  @Patch("me/mode")
  @HttpCode(200)
  mode(@Body() body: unknown,@Req() request: AuthRequest) {
    return this.auth.setMode(sessionToken(request,this.config),parse(AccountModeSchema,body).mode);
  }
  @Post('me/profile')
  @HttpCode(200)
  profile(@Body() body: unknown,@Req() request: AuthRequest) {
    const input=parse(RegistrationSchema.pick({display_name:true}),body);
    return this.auth.updateProfile(sessionToken(request,this.config),input.display_name,request.correlationId);
  }
  @Post('auth/recovery-emails')
  @HttpCode(202)
  recovery(@Body() body: unknown,@Req() request: AuthRequest) {
    return this.auth.requestRecovery(parse(RecoverySchema,body).email,peer(request));
  }
  @Post('auth/password-resets')
  @HttpCode(200)
  reset(@Body() body: unknown,@Req() request: AuthRequest) {
    const input = parse(PasswordResetSchema,body);
    return this.auth.resetPassword(input.token,input.password,peer(request),request.correlationId);
  }
  @Post('me/roles')
  @HttpCode(200)
  roles(@Body() body: unknown,@Req() request: AuthRequest) {
    return this.auth.changeRoles(sessionToken(request,this.config),parse(RolesSchema,body).roles,request.correlationId);
  }
  @Get('auth/sessions')
  sessions(@Req() request: AuthRequest) { return this.auth.sessions(sessionToken(request,this.config)); }
  @Delete('auth/sessions/others')
  @HttpCode(204)
  revokeOthers(@Req() request: AuthRequest) {
    return this.auth.revokeSessions(sessionToken(request,this.config),'others',request.correlationId);
  }
  @Delete('auth/sessions/by-id/:id')
  @HttpCode(204)
  revoke(@Param('id') id: string,@Req() request: AuthRequest) {
    return this.auth.revokeSessions(sessionToken(request,this.config),parse(z.uuid(),id),request.correlationId);
  }
  @Delete("auth/sessions/current")
  @HttpCode(204)
  async logout(@Req() request: AuthRequest,@Res({passthrough:true}) response: Response) {
    await this.auth.logout(sessionToken(request,this.config),request.correlationId);
    response.clearCookie(sessionCookieName(this.config),{httpOnly:true,secure:this.config.mode==="production",sameSite:"lax",path:"/"});
  }
}
@Controller("dev")
class DevelopmentMailController {
  constructor(@Inject(CONFIG) private readonly config: Config) {}
  @Get("mail")
  async inbox(@Req() request: Request) {
    if (this.config.mode==="production" || this.config.mailTransport!=="capture" ||
        !["127.0.0.1","::1","::ffff:127.0.0.1"].includes(peer(request)))
      throw new ApiProblem(404,"NOT_FOUND","Not found.");
    const filenames = await readdir(this.config.mailDir).catch(()=>[]);
    const messages = await Promise.all(filenames.filter(name=>/^[a-f0-9-]{36}\.json$/.test(name)).map(async name=>JSON.parse(await readFile(join(this.config.mailDir,name),"utf8"))));
    return {development_only:true,messages:messages.sort((a,b)=>b.captured_at.localeCompare(a.captured_at))};
  }
}
export async function createApplication(config: Config,database: Database,now:()=>Date=()=>new Date(),verifier:GuardianVerifier|undefined=guardianVerifier(config),scanner:EvidenceScanner|undefined=evidenceScanner(config),paymentProvider:PaymentProvider|undefined=config.payments?new RazorpayProvider(config.payments):undefined,notificationDelivery?:NotificationDelivery): Promise<INestApplication> {
  if(config.staffPolicy){
    const owner=(await database.pool.query('SELECT u.id FROM users u JOIN staff_accounts s ON s.user_id=u.id WHERE u.id=$1 AND u.status=\'ACTIVE\' AND u.email_verified_at IS NOT NULL AND s.enabled=true',[config.staffPolicy.superAdminId])).rows[0];
    if(!owner)throw new Error('Configured Super Admin must already be an active verified staff account');
  }
  const auth = new AuthService(database,config,now);
  const staff = new StaffService(database,config,auth,now);
  const learners=new LearnersService(database,config,auth,staff,verifier,now);
  const catalogue=new CatalogueService(database,staff);
  const tutors=new TutorsService(database,config,auth,staff,scanner,now);
  const listings=new ListingsService(database,auth,staff,catalogue,tutors,now);
  const discovery=new DiscoveryService(database,config,now,new ReviewPublication(config,learners.policy().policy));
  const availability=new AvailabilityService(database,config,discovery,listings,now);
  const paidAccess=new PaidAccess(config,now);
  const refunds=new RefundsService(database,config,auth,staff,supportsRefunds(paymentProvider)?paymentProvider:undefined,now);
  const financialEvents=new FinancialEvents(database,config,supportsRefunds(paymentProvider)?paymentProvider:undefined,refunds,now);
  const finance=new FinanceService(database,config,auth,staff,refunds,now);
  const settlementRecords=new SettlementReconciliation(database,config,auth,staff,paymentProvider,now);
  const records=new ReconciliationService(database,config,auth,staff,now);
  const contactRequests=new ContactRequestsService(database,config,auth,learners,listings,paidAccess,discovery,now);
  const connections=new ConnectionsService(database,config,auth,learners,listings,tutors,paidAccess,now);
  const reviews=new ReviewsService(database,config,auth,staff,connections,now);
  const notifications=new NotificationsService(database,config,auth,staff,connections,discovery,now,notificationDelivery);
  const photos=new TutorPhotosService(database,config,auth,staff,scanner,now);
  const chat=new ChatService(connections,config,database,now);
  const classes=new ClassesService(connections,config,now);
  const realtime=new ChatRealtime(chat,config);
  const safety=new SafetyService(database,auth,config,staff,now);
  const operations=new Operations(database,config,staff,now,{NOTIFICATION:(...args)=>notifications.retry(...args),REFUND:(...args)=>refunds.retry(...args),RECONCILIATION:(...args)=>settlementRecords.retry(...args)});
  const metrics=new MarketplaceMetrics(database,config,discovery,auth,staff,now);
  const publicPages=new PublicPages(config,discovery,catalogue);
  const privacy=new PrivacyService(database,config,auth,staff,now);
  const support=new SupportService(database,config,auth,staff,reviews,safety,finance,now);
  const feedback=new FeedbackService(database,config,auth,staff,scanner,now);
  const community=new CommunityService(database,config,auth,staff,now);
  const communityRealtime=new CommunityRealtime(community,config);
  const paymentEvents=new PaymentEvents(database,config,paymentProvider,now);
  const tutorPresence=new TutorPresenceService(database,auth,now,new PlaceCoordinates(database,config.geocoding?nominatimGeocoder(config.geocoding):undefined,now));
  const assistedOnboarding=new AssistedOnboardingService(database,config,auth,staff,now);
  const googleSignIn=new GoogleSignIn(database,config,auth,now);
  const publicTutors=new PublicTutors(database,config,now);
  const tutorOnboardingDrafts=new TutorOnboardingDrafts(database,config,auth,now);
  const tutorReputation=new TutorReputationService(database,config,auth,staff,publicTutors,now);
  const savedTutors=new SavedTutorsService(database,auth,publicTutors,now);
  const admin=new AdminService(database,config,staff,now);
  const coupons=new CouponsService(database,config,auth,staff,now);
  const payments=new PaymentsService(database,config,auth,learners,listings,paidAccess,paymentProvider,now,coupons,tutors);
  @Module({
    controllers:[GoogleSignInController,AssistedOnboardingController,TutorOnboardingDraftsController,TutorReputationController,SavedTutorsController,TutorPresenceController,PublicTutorsController,AdminController,CouponsController,ClassesController,OperationsController,MarketplaceMetricsController,PublicPagesController,PrivacyController,SupportController,FeedbackController,CommunityController,ReviewsController,NotificationStaffController,NotificationsController,SettlementController,ReconciliationController,FinanceController,RefundsController,PaymentsController,SafetyController,ChatController,AccountController,StaffController,LearnersController,CatalogueController,TutorsController,ListingsController,DiscoveryController,AvailabilityController,ContactRequestsController,ConnectionsController,TutorPhotosController,...(config.mode!=="production"&&config.mailTransport==="capture"?[DevelopmentMailController]:[])],
    providers:[{provide:GoogleSignIn,useValue:googleSignIn},{provide:AssistedOnboardingService,useValue:assistedOnboarding},{provide:TutorOnboardingDrafts,useValue:tutorOnboardingDrafts},{provide:TutorReputationService,useValue:tutorReputation},{provide:TutorPresenceService,useValue:tutorPresence},{provide:SavedTutorsService,useValue:savedTutors},{provide:PublicTutors,useValue:publicTutors},{provide:AdminService,useValue:admin},{provide:CouponsService,useValue:coupons},{provide:ClassesService,useValue:classes},{provide:Operations,useValue:operations},{provide:MarketplaceMetrics,useValue:metrics},{provide:PublicPages,useValue:publicPages},{provide:PrivacyService,useValue:privacy},{provide:SupportService,useValue:support},{provide:FeedbackService,useValue:feedback},{provide:CommunityService,useValue:community},{provide:CommunityRealtime,useValue:communityRealtime},{provide:ReviewsService,useValue:reviews},{provide:NotificationsService,useValue:notifications},{provide:SettlementReconciliation,useValue:settlementRecords},{provide:ReconciliationService,useValue:records},{provide:FinancialEvents,useValue:financialEvents},{provide:FinanceService,useValue:finance},{provide:RefundsService,useValue:refunds},{provide:PaymentEvents,useValue:paymentEvents},{provide:PaymentsService,useValue:payments},{provide:SafetyService,useValue:safety},{provide:ChatRealtime,useValue:realtime},{provide:ChatService,useValue:chat},{provide:TutorPhotosService,useValue:photos},{provide:AuthService,useValue:auth},{provide:StaffService,useValue:staff},{provide:LearnersService,useValue:learners},{provide:CatalogueService,useValue:catalogue},{provide:TutorsService,useValue:tutors},{provide:ListingsService,useValue:listings},{provide:DiscoveryService,useValue:discovery},{provide:AvailabilityService,useValue:availability},{provide:ContactRequestsService,useValue:contactRequests},{provide:ConnectionsService,useValue:connections},{provide:CONFIG,useValue:config},{provide:Database,useValue:database}],
  }) class ApplicationModule {}
  const app = await NestFactory.create(ApplicationModule,{logger:false,bodyParser:false});
  const express = app.getHttpAdapter().getInstance();
  express.disable("x-powered-by");
  app.use((request:Request,response:Response,next:()=>void)=>{if(config.deploymentEnvironment==='staging'||!/^\/v1\/discovery\/[a-f0-9-]{36}\/photos\/[a-f0-9-]{36}$/.test(request.path))response.setHeader('X-Robots-Tag','noindex');next();});
  express.set("trust proxy",config.mode==='production'?'loopback':false);
  app.use((request: AuthRequest,response: Response,next:()=>void)=>{
    request.correlationId=randomUUID();
    response.setHeader("X-Correlation-Id",request.correlationId);
    response.setHeader("Cache-Control","no-store");
    next();
  });
  app.use(helmet());
  if(config.recoveryConsole)app.use((request:Request,response:Response,next:()=>void)=>{
    if(request.path.startsWith('/v1/staff/')||request.path.startsWith('/v1/auth/')||request.method==='GET'&&request.path==='/v1/me'){next();return;}
    response.status(503).json({code:'RECOVERY_IN_PROGRESS',message:'The platform is temporarily unavailable during recovery.'});
  });
  app.enableCors({credentials:true,origin:(origin: string | undefined,callback: (error: Error | null,allow: boolean)=>void)=>callback(null,!origin||config.allowedOrigins.includes(origin))});
  app.use((request:AuthRequest,response:Response,next:()=>void)=>{
    if (request.method==='POST'&&request.path==='/v1/payments/razorpay/webhooks') {next();return;}
    if (["POST","PUT","PATCH","DELETE"].includes(request.method)) {
      if (!request.headers.origin || !config.allowedOrigins.includes(request.headers.origin)) {
        response.status(403).json({code:"ORIGIN_NOT_ALLOWED",message:"Request origin is not allowed.",correlation_id:request.correlationId});return;
      }
      if (!request.is("application/json")) {
        response.status(415).json({code:"JSON_REQUIRED",message:"Use application/json.",correlation_id:request.correlationId});return;
      }
    }
    next();
  });
  const webhookRaw=raw({type:'application/json',limit:'64kb'});
  app.use((request:Request,response:Response,next:()=>void)=>{if(request.method==='POST'&&request.path==='/v1/payments/razorpay/webhooks'){webhookRaw(request,response,next);}else next();});
  const formJson=json({limit:'8kb',strict:true});const uploadJson=json({limit:'1400kb',strict:true});
  app.use((request:Request,response:Response,next:()=>void)=>{if(request.path==='/v1/payments/razorpay/webhooks'&&request.method==='POST'){next();return;}((['/v1/me/tutor/evidence','/v1/me/tutor/identity','/v1/me/tutor/photo','/v1/me/feedback'].includes(request.path)||/^\/v1\/staff\/tutor-onboarding\/[0-9a-f-]{36}\/as-tutor\/tutor\/photo$/.test(request.path))&&request.method==='POST'?uploadJson:formJson)(request,response,next);});
  app.useGlobalFilters(new ProblemsFilter());
  await app.init();
  return app;
}
