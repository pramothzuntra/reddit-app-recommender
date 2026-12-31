# Reddit Devvit Rules Summary

1.Reddit Developer Policies: Every Devvit application must comply with Reddit's Developer Terms, User Agreement, Content Policy and official Devvit Rules. Applications must provide genuine functionality and maintain a safe and reliable experience within Reddit communities.

2.Application Functionality and Safety: Applications must have a clear purpose, accurate descriptions and properly tested features. They must not generate harmful or misleading content, engage in spam, manipulate votes or karma, or perform actions that disturb subreddit communities.

3.Devvit Triggers: Triggers must be configured correctly to respond to supported Reddit events, such as post submissions and deletions. Automated actions should execute only when required and must avoid duplicate replies or unnecessary interactions.

4.Redis and Data Storage: Redis must be used responsibly to store only the information necessary for application functionality. Stored data should have appropriate expiry periods, and sensitive information such as usernames, user IDs and post content must not be unnecessarily stored.

5.Application Settings and Configuration: Application settings must be configured properly to control features and application behaviour. The `devvit.json` configuration file should declare the required permissions, capabilities, triggers and external domain access needed by the application.

6.HTTP Fetch and External Services: Applications using HTTP Fetch must declare the external domains they need and obtain the required permissions and approvals. API keys, authentication tokens and other credentials must remain secure and must never be exposed in the repository.

7.Privacy and Data Protection: Applications must collect and process only the minimum information necessary. Reddit content must not be sold, misused or used to train, fine-tune or improve AI models. User privacy and applicable data protection requirements must always be respected.

8.Data Deletion Requirements: Applications must properly handle deleted Reddit posts and comments. Associated information stored in Redis, databases or external services must be removed as required, ensuring that deleted content does not remain unnecessarily stored.

9.AI and External Application Links: Only approved LLM providers should be used for AI-powered features, and AI-generated responses must be relevant and appropriate. External application links and third-party services must follow Reddit's policies and receive the necessary approvals before use.

10.Documentation and Developer Responsibilities: Developers must maintain accurate documentation, including a README explaining the application's purpose, configuration and usage. Applications should remain silent when recommendations are irrelevant or uncertain, respect moderator decisions, protect confidential information and follow the latest official Reddit documentation.