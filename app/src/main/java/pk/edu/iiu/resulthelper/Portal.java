package pk.edu.iiu.resulthelper;

/** The only addresses on which the bot's scripts may run. */
final class Portal {
    static boolean is(String url) {
        return url != null && (url.startsWith("https://cms.iiu.edu.pk/portal/")
                || url.startsWith("https://faculty.iiu.edu.pk/"));
    }
}
