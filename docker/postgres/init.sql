-- Deep Agent Architecture Database Initialization

-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Create schemas
CREATE SCHEMA IF NOT EXISTS agent;
CREATE SCHEMA IF NOT EXISTS memory;
CREATE SCHEMA IF NOT EXISTS jobs;

-- Agent execution logs table
CREATE TABLE IF NOT EXISTS agent.agent_executions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    goal TEXT NOT NULL,
    context JSONB,
    priority VARCHAR(20) DEFAULT 'medium',
    status VARCHAR(20) DEFAULT 'pending',
    result JSONB,
    execution_time INTEGER, -- in milliseconds
    user_id VARCHAR(255),
    session_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

-- Memory storage table
CREATE TABLE IF NOT EXISTS memory.memories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    type VARCHAR(50) NOT NULL,
    content TEXT,
    metadata JSONB,
    importance DECIMAL(3,2) DEFAULT 0.5,
    user_id VARCHAR(255),
    session_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE,
    is_consolidated BOOLEAN DEFAULT FALSE
);

-- Job execution logs table
CREATE TABLE IF NOT EXISTS jobs.job_executions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id VARCHAR(255) NOT NULL,
    queue_name VARCHAR(100) NOT NULL,
    job_name VARCHAR(255),
    data JSONB,
    status VARCHAR(20) DEFAULT 'active',
    result JSONB,
    error TEXT,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    duration INTEGER, -- in milliseconds
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 3,
    priority INTEGER DEFAULT 0
);

-- MCP server configurations
CREATE TABLE IF NOT EXISTS agent.mcp_servers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) UNIQUE NOT NULL,
    transport VARCHAR(50) NOT NULL, -- 'http', 'stdio', 'sse'
    endpoint VARCHAR(500),
    config JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    last_connected TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Vector embeddings metadata
CREATE TABLE IF NOT EXISTS memory.vector_embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    content_id VARCHAR(255) NOT NULL,
    content TEXT,
    embedding VECTOR(768), -- Adjust dimension based on your embedding model
    metadata JSONB,
    collection VARCHAR(255) DEFAULT 'default',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_agent_executions_user_id ON agent.agent_executions(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_executions_session_id ON agent.agent_executions(session_id);
CREATE INDEX IF NOT EXISTS idx_agent_executions_status ON agent.agent_executions(status);
CREATE INDEX IF NOT EXISTS idx_agent_executions_created_at ON agent.agent_executions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memory.memories(user_id);
CREATE INDEX IF NOT EXISTS idx_memories_session_id ON memory.memories(session_id);
CREATE INDEX IF NOT EXISTS idx_memories_type ON memory.memories(type);
CREATE INDEX IF NOT EXISTS idx_memories_importance ON memory.memories(importance DESC);
CREATE INDEX IF NOT EXISTS idx_memories_expires_at ON memory.memories(expires_at);

CREATE INDEX IF NOT EXISTS idx_job_executions_queue_name ON jobs.job_executions(queue_name);
CREATE INDEX IF NOT EXISTS idx_job_executions_status ON jobs.job_executions(status);
CREATE INDEX IF NOT EXISTS idx_job_executions_created_at ON jobs.job_executions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mcp_servers_name ON agent.mcp_servers(name);
CREATE INDEX IF NOT EXISTS idx_mcp_servers_active ON agent.mcp_servers(is_active);

CREATE INDEX IF NOT EXISTS idx_vector_embeddings_collection ON memory.vector_embeddings(collection);
CREATE VECTOR INDEX IF NOT EXISTS idx_vector_embeddings_embedding ON memory.vector_embeddings USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Create views for analytics
CREATE OR REPLACE VIEW agent.agent_performance AS
SELECT
    DATE_TRUNC('hour', created_at) AS hour,
    COUNT(*) AS total_executions,
    AVG(execution_time) AS avg_execution_time,
    SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS successful_executions,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_executions
FROM agent.agent_executions
WHERE created_at >= NOW() - INTERVAL '24 hours'
GROUP BY DATE_TRUNC('hour', created_at)
ORDER BY hour DESC;

CREATE OR REPLACE VIEW jobs.queue_performance AS
SELECT
    queue_name,
    COUNT(*) AS total_jobs,
    AVG(duration) AS avg_duration,
    SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_jobs,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_jobs,
    MAX(completed_at) AS last_job_completed
FROM jobs.job_executions
WHERE completed_at >= NOW() - INTERVAL '24 hours'
GROUP BY queue_name;

-- Insert sample MCP server configuration (for development)
INSERT INTO agent.mcp_servers (name, transport, endpoint, config)
VALUES
    ('filesystem', 'stdio', '/usr/local/bin/npx', '{"args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]}'::jsonb),
    ('git', 'stdio', '/usr/local/bin/npx', '{"args": ["-y", "@modelcontextprotocol/server-git", "--repository", "/tmp/repo"]}'::jsonb),
    ('sqlite', 'stdio', '/usr/local/bin/npx', '{"args": ["-y", "@modelcontextprotocol/server-sqlite", "--db-path", "/tmp/test.db"]}'::jsonb)
ON CONFLICT (name) DO NOTHING;

-- Create function for memory cleanup
CREATE OR REPLACE FUNCTION memory.cleanup_expired_memories()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM memory.memories
    WHERE expires_at IS NOT NULL AND expires_at < NOW();

    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Create function for job cleanup
CREATE OR REPLACE FUNCTION jobs.cleanup_old_jobs(days_old INTEGER DEFAULT 30)
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM jobs.job_executions
    WHERE completed_at IS NOT NULL
      AND completed_at < NOW() - INTERVAL '1 day' * days_old;

    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;