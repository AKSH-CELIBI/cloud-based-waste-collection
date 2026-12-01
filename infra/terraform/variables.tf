variable "aws_region" {
  type    = string
  default = "ap-south-1"
}

variable "project_name" {
  type    = string
  default = "waste-cloud-mumbai"
}

variable "super_admin_email" {
  type        = string
  description = "Default Super Admin email created in Cognito"
}
