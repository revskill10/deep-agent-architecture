# Deep Agent Architecture

A comprehensive AI agent system built with NestJS, featuring advanced capabilities for long-running background jobs, multi-agent orchestration, and AI-powered task execution.

## 🚀 Quick Start

### Prerequisites

- Docker and Docker Compose
- Git
- At least 4GB RAM available
- Google Gemini API key

### Environment Setup

1. Clone the repository:
```bash
git clone <repository-url>
cd deep-agent-architecture
```

2. Copy environment file and configure:
```bash
cp .env.example .env
```

3. Edit `.env` and add your Gemini API key:
```bash
GEMINI_API_KEY=your_actual_gemini_api_key_here
```

4. Start the services:
```bash
docker-compose up -d
```

The application will be available at:
- **API**: http://localhost:3000
- **Grafana**: http://localhost:3001 (admin/admin)
- **Prometheus**: http://localhost:9090
- **pgAdmin**: http://localhost:5050 (admin@deep-agent.local/admin)
- **Redis Commander**: http://localhost:8081

## 📋 API Endpoints

### Agent Operations

```bash
# Execute a goal
POST /agent/goal
{
  "goal": "Analyze the latest trends in AI",
  "priority": "high",
  "async": false
}

# Chat with the agent
POST /agent/chat
{
  "message": "What can you help me with?",
  "sessionId": "optional-session-id"
}

# Get agent status
GET /agent/status
```

### Background Jobs

```bash
# Create agent job
POST /jobs/agent
{
  "goal": "Research quantum computing",
  "priority": "medium"
}

# Get job status
GET /jobs/agent-jobs/{jobId}

# Get queue stats
GET /jobs/queue/agent-jobs/stats
```

### Monitoring

```bash
# Health check
GET /monitoring/health

# Metrics (Prometheus format)
GET /monitoring/metrics

# System dashboard
GET /monitoring/dashboard
```

## 🏗️ Architecture Components

### Core Services

1. **Agent Service** - Main orchestrator for goal execution and chat
2. **Background Jobs** - BullMQ-based job processing system
3. **Memory System** - Multi-tier memory management
4. **RAG Service** - Retrieval-Augmented Generation
5. **Multi-Agent Orchestration** - Specialized agent coordination
6. **Tool Orchestration** - Dynamic tool selection and execution
7. **MCP Integration** - Model Context Protocol support

### Infrastructure

- **NestJS** - Node.js framework
- **PostgreSQL** - Primary database
- **Redis** - Caching and message queuing
- **ChromaDB** - Vector database for embeddings
- **Prometheus** - Metrics collection
- **Grafana** - Monitoring dashboard

## 🔧 Development

### Local Development Setup

```bash
# Install dependencies
npm install

# Start development services
docker-compose -f docker-compose.dev.yml up -d

# Start the application
npm run start:dev
```

### Running Tests

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

### Code Quality

```bash
# Lint code
npm run lint

# Format code
npm run format

# Build for production
npm run build
```

## 📊 Monitoring & Observability

### Health Checks

The application provides comprehensive health checks:

- **Liveness**: Basic health for container orchestration
- **Readiness**: Full health check including all dependencies
- **Detailed**: Complete system status with metrics

### Metrics

Prometheus metrics are exposed at `/monitoring/prometheus`:

- HTTP request metrics
- Agent execution metrics
- Queue performance metrics
- Memory usage metrics
- AI service usage metrics

### Dashboards

Grafana dashboard includes:

- System health overview
- HTTP request monitoring
- Agent goal execution tracking
- Queue performance metrics
- Memory usage visualization
- AI service usage analytics

## 🔒 Security

### Environment Variables

Never commit sensitive data. Use environment variables for:

- `GEMINI_API_KEY` - Google Gemini API key
- `JWT_SECRET` - JWT signing secret
- `DATABASE_PASSWORD` - Database password
- `REDIS_PASSWORD` - Redis password (optional)

### Production Deployment

1. Use secrets management (Docker secrets, Kubernetes secrets, etc.)
2. Enable HTTPS/TLS
3. Configure firewall rules
4. Set up log aggregation
5. Enable rate limiting
6. Configure backup strategies

## 🚀 Deployment

### Docker Production Deployment

```bash
# Build and deploy
docker-compose up -d

# Scale the application
docker-compose up -d --scale deep-agent=3

# View logs
docker-compose logs -f deep-agent

# Update deployment
docker-compose pull && docker-compose up -d
```

### Kubernetes Deployment

Use the provided Kubernetes manifests in the `k8s/` directory:

```bash
kubectl apply -f k8s/
```

### Environment-Specific Configurations

- **Development**: `docker-compose.dev.yml`
- **Production**: `docker-compose.yml`
- **Staging**: `docker-compose.staging.yml`

## 📚 API Documentation

### Swagger/OpenAPI

When `ENABLE_SWAGGER=true`, API documentation is available at:
http://localhost:3000/api

### Example Usage

#### Execute a Complex Goal

```bash
curl -X POST http://localhost:3000/agent/goal \
  -H "Content-Type: application/json" \
  -d '{
    "goal": "Research the impact of AI on healthcare and create a comprehensive report",
    "priority": "high",
    "context": {
      "deadline": "2024-12-31",
      "format": "markdown"
    }
  }'
```

#### Chat Interaction

```bash
curl -X POST http://localhost:3000/agent/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Can you help me analyze some data?",
    "userId": "user123"
  }'
```

#### Monitor Job Progress

```bash
# Get job status
curl http://localhost:3000/jobs/agent-jobs/{job-id}

# Get queue statistics
curl http://localhost:3000/jobs/queue/agent-jobs/stats
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

- **Documentation**: See individual service README files
- **Issues**: GitHub Issues
- **Discussions**: GitHub Discussions

## 🔄 Version History

- **v1.0.0**: Initial release with complete deep agent architecture
  - Multi-agent orchestration
  - Background job processing
  - Memory management system
  - MCP integration
  - Monitoring and health checks
  - Docker containerization