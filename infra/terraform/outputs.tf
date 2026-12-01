output "cognito_user_pool_id" {
  value = aws_cognito_user_pool.main.id
}

output "cognito_app_client_id" {
  value = aws_cognito_user_pool_client.web.id
}

output "sqs_queue_url" {
  value = aws_sqs_queue.pickup_requests.url
}

output "photos_bucket" {
  value = aws_s3_bucket.photos.bucket
}

output "web_bucket" {
  value = aws_s3_bucket.web.bucket
}

output "websocket_endpoint" {
  value = aws_apigatewayv2_api.ws.api_endpoint
}
