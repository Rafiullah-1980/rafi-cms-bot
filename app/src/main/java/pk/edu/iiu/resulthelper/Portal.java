package pk.edu.iiu.resulthelper;

/** The only addresses on which the app's scripts may run. */
final class Portal {

    /** Allow any http/https URL. Used for Capture which only reads screen outline. */
    static boolean isUniversity(String url) {
        return isHttpUrl(url);
    }

    /** Allow any http/https URL. Used for "CMS Auto". */
    static boolean isCms(String url) {
        return isHttpUrl(url);
    }

    /** Allow any http/https URL. Used for question bot. */
    static boolean is(String url) {
        return isHttpUrl(url);
    }

    /** Helper: checks if url is valid http or https */
    private static boolean isHttpUrl(String url) {
        if (url == null) return false;
        url = url.trim();
        return url.startsWith("http://") || url.startsWith("https://");
    }
}
