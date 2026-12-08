package com.management.constant;

public class Constants {

	public static final String ROLE_ADMIN = "ADMIN";

	public static final String ROLE_MANAGER = "MANAGER";

	public static final String ROLE_STAFF = "STAFF";

	@Deprecated
	public static final String ROLE_SUPER_ADMIN = "ADMIN";

	public static final String ROLE_CUSTOMER = "CUSTOMER";

	public static final Integer PASSWORD_LENGTH = 6;

	public static final String PREFIX_URL_SHP_USR= "/shop-user-images/";

	public static final String PREFIX_URL_SERVICE_IMG = "/service-images/";

	public static final Integer EXPIRATION_TIME = 1000 * 60 * 60 * 10; // 10 hours
			//1000 * 60 * 2; // 2 minutes in milliseconds

			//1000 * 60 * 60 * 10; // 10 hours

}
