terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.70"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# 1. Cost Safety: $1/month Budget Alert
resource "aws_budgets_budget" "monthly_cap" {
  name         = "${var.project_name}-monthly-budget"
  budget_type  = "COST"
  limit_amount = "1.0"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.super_admin_email]
  }
}

# 2. Cognito User Pool + Role Groups + Default Super Admin (50k MAUs Free)
resource "aws_cognito_user_pool" "main" {
  name                     = "${var.project_name}-users"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  password_policy {
    minimum_length    = 8
    require_lowercase = true
    require_numbers   = true
    require_symbols   = false
    require_uppercase = true
  }
}

resource "aws_cognito_user_pool_client" "web" {
  name         = "${var.project_name}-web"
  user_pool_id = aws_cognito_user_pool.main.id
  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]
}

locals {
  roles = ["super_admin", "admin", "fleet_manager", "driver", "generator"]
}

resource "aws_cognito_user_group" "roles" {
  for_each     = toset(local.roles)
  name         = each.value
  user_pool_id = aws_cognito_user_pool.main.id
}

resource "aws_cognito_user" "super_admin" {
  user_pool_id = aws_cognito_user_pool.main.id
  username     = var.super_admin_email
  attributes = {
    email          = var.super_admin_email
    email_verified = "true"
  }
}

resource "aws_cognito_user_in_group" "super_admin_group" {
  user_pool_id = aws_cognito_user_pool.main.id
  group_name   = aws_cognito_user_group.roles["super_admin"].name
  username     = aws_cognito_user.super_admin.username
}

# 3. SQS Queue + DLQ (1M requests/month Free)
resource "aws_sqs_queue" "dlq" {
  name                      = "${var.project_name}-pickup-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "pickup_requests" {
  name                       = "${var.project_name}-pickup-requests"
  visibility_timeout_seconds = 60
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq.arn
    maxReceiveCount     = 5
  })
}

# 4. DynamoDB Tables (25 GB + On-Demand Free Tier)
resource "aws_dynamodb_table" "vehicle_positions" {
  name         = "${var.project_name}_vehicle_positions"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "vehicle_id"
  range_key    = "ts"

  attribute {
    name = "vehicle_id"
    type = "S"
  }
  attribute {
    name = "ts"
    type = "N"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
}

resource "aws_dynamodb_table" "ws_connections" {
  name         = "${var.project_name}_ws_connections"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "connection_id"

  attribute {
    name = "connection_id"
    type = "S"
  }
  attribute {
    name = "channel"
    type = "S"
  }

  global_secondary_index {
    name            = "channel-index"
    hash_key        = "channel"
    projection_type = "KEYS_ONLY"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
}

resource "aws_dynamodb_table" "matrix_cache" {
  name         = "${var.project_name}_matrix_cache"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "route_key"

  attribute {
    name = "route_key"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
}

# 5. S3 Buckets (Photos + Frontend Build)
resource "aws_s3_bucket" "photos" {
  bucket_prefix = "${var.project_name}-photos-"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "photos" {
  bucket                  = aws_s3_bucket.photos.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket" "web" {
  bucket_prefix = "${var.project_name}-web-"
  force_destroy = true
}

# 6. API Gateway WebSocket API (1M msgs/month Free Tier) + CloudWatch Monitoring
resource "aws_apigatewayv2_api" "ws" {
  name                       = "${var.project_name}-ws"
  protocol_type              = "WEBSOCKET"
  route_selection_expression = "$request.body.action"
}

resource "aws_cloudwatch_log_group" "sim_logs" {
  name              = "/aws/waste-cloud/${var.project_name}/simulation"
  retention_in_days = 7
}
