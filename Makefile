# Deep Agent Architecture Makefile

.PHONY: help install build test lint format clean dev prod up down logs restart

# Default target
help: ## Show this help message
	@echo "Deep Agent Architecture - Development Commands"
	@echo ""
	@echo "Available commands:"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

# Installation
install: ## Install dependencies
	npm install

install-prod: ## Install production dependencies only
	npm ci --only=production

# Development
dev: ## Start development environment
	docker-compose -f docker-compose.dev.yml up -d
	npm run start:dev

dev-build: ## Build and start development environment
	docker-compose -f docker-compose.dev.yml up --build -d
	npm run start:dev

# Production
prod: ## Start production environment
	docker-compose up -d

prod-build: ## Build and start production environment
	docker-compose up --build -d

# Docker commands
up: ## Start all services
	docker-compose up -d

down: ## Stop all services
	docker-compose down

restart: ## Restart all services
	docker-compose restart

logs: ## Show logs from all services
	docker-compose logs -f

logs-api: ## Show logs from API service only
	docker-compose logs -f deep-agent

build: ## Build Docker images
	docker-compose build

build-no-cache: ## Build Docker images without cache
	docker-compose build --no-cache

# Database
db-migrate: ## Run database migrations
	docker-compose exec deep-agent npm run migration:run

db-seed: ## Seed database with initial data
	docker-compose exec deep-agent npm run seed

# Testing
test: ## Run all tests
	npm run test

test-watch: ## Run tests in watch mode
	npm run test:watch

test-cov: ## Run tests with coverage
	npm run test:cov

test-e2e: ## Run end-to-end tests
	npm run test:e2e

# Code quality
lint: ## Run linter
	npm run lint

lint-fix: ## Run linter with auto-fix
	npm run lint:fix

format: ## Format code
	npm run format

type-check: ## Run TypeScript type checking
	npm run build

# Cleanup
clean: ## Clean up containers and volumes
	docker-compose down -v
	docker system prune -f

clean-all: ## Clean up everything including images
	docker-compose down -v --rmi all
	docker system prune -f -a

# Monitoring
monitor: ## Open monitoring dashboard URLs
	@echo "🌐 API: http://localhost:3000"
	@echo "📊 Grafana: http://localhost:3001 (admin/admin)"
	@echo "📈 Prometheus: http://localhost:9090"
	@echo "🐘 pgAdmin: http://localhost:5050"
	@echo "🔴 Redis Commander: http://localhost:8081"

health: ## Check system health
	curl -f http://localhost:3000/monitoring/health || echo "Service not healthy"

# Deployment
deploy-dev: ## Deploy to development environment
	docker-compose -f docker-compose.dev.yml up -d --build

deploy-prod: ## Deploy to production environment
	docker-compose up -d --build

rollback: ## Rollback to previous deployment
	docker-compose up -d --no-deps deep-agent

# Database management
db-backup: ## Backup database
	docker-compose exec postgres pg_dump -U deep_agent deep_agent > backup_$(shell date +%Y%m%d_%H%M%S).sql

db-restore: ## Restore database from backup (usage: make db-restore FILE=backup_file.sql)
	docker-compose exec -T postgres psql -U deep_agent deep_agent < $(FILE)

# Scaling
scale-api: ## Scale API service (usage: make scale-api REPLICAS=3)
	docker-compose up -d --scale deep-agent=$(REPLICAS)

# Logs and debugging
logs-tail: ## Show last 100 lines of logs
	docker-compose logs --tail=100 -f

logs-api-tail: ## Show last 100 lines of API logs
	docker-compose logs --tail=100 -f deep-agent

debug: ## Start API in debug mode
	docker-compose exec deep-agent npm run start:debug

# Environment management
env-check: ## Check if required environment variables are set
	@echo "Checking environment variables..."
	@if [ -z "$(GEMINI_API_KEY)" ]; then echo "❌ GEMINI_API_KEY not set"; exit 1; else echo "✅ GEMINI_API_KEY set"; fi
	@if [ -z "$(JWT_SECRET)" ]; then echo "❌ JWT_SECRET not set"; exit 1; else echo "✅ JWT_SECRET set"; fi
	@echo "All required environment variables are set!"

env-example: ## Generate .env from .env.example
	cp .env.example .env
	@echo "✅ .env file created from .env.example"
	@echo "⚠️  Please edit .env and set your actual values"

# Information
info: ## Show system information
	@echo "🐳 Docker containers:"
	@docker-compose ps
	@echo ""
	@echo "📊 System resources:"
	@docker system df
	@echo ""
	@echo "🔍 Service versions:"
	@docker-compose exec deep-agent node --version
	@docker-compose exec deep-agent npm --version

status: ## Show deployment status
	@echo "🚀 Deep Agent Architecture Status"
	@echo "=================================="
	@echo ""
	@echo "Services:"
	@docker-compose ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
	@echo ""
	@echo "Health Check:"
	@curl -s http://localhost:3000/monitoring/health | jq . || echo "Service not responding"
	@echo ""
	@echo "Recent Logs:"
	@docker-compose logs --tail=5 deep-agent 2>/dev/null || echo "No recent logs"