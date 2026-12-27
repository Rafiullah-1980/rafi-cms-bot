package pk.edu.iiu.resulthelper;

/** The only addresses on which the app's scripts may run. */
final class Portal {
    /** Any page of the faculty portal or the CMS: enough for Capture, which only reads the screen's outline. */
    static boolean isUniversity(String url) {
        return url != null && (url.startsWith("https://cms.iiu.edu.pk/")
                || url.startsWith("https://faculty.iiu.edu.pk/"));
    }

    /** The CMS itself, where "CMS Auto" acts. */
    static boolean isCms(String url) {
        return url != null && url.startsWith("https://cms.iiu.edu.pk/web");
    }

    /** Where the question bot may act. */
    static boolean is(String url) {
        return url != null && (url.startsWith("https://cms.iiu.edu.pk/portal/")
                || url.startsWith("https://faculty.iiu.edu.pk/"));
    }
}
