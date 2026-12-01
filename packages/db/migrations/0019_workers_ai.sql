-- Cloudflare Workers AI as an AI service type: called through the Workers' own AI binding (env.AI), so it has no key and no address.
ALTER TABLE "ai_service" DROP CONSTRAINT "ai_service_provider_check";--> statement-breakpoint
ALTER TABLE "ai_service" ADD CONSTRAINT "ai_service_provider_check" CHECK ("ai_service"."provider" in ('anthropic', 'openai', 'gemini', 'openai_compatible', 'workers_ai'));
