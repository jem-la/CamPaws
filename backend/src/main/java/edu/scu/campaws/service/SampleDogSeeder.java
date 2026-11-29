package edu.scu.campaws.service;

import edu.scu.campaws.domain.DogProfile;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;

/** Seeds an empty database with the campus dogs, and swaps in the real dogs for the old placeholders. Disable with campaws.seed.enabled=false. */
@Component
@ConditionalOnProperty(name = "campaws.seed.enabled", havingValue = "true", matchIfMissing = true)
public class SampleDogSeeder implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(SampleDogSeeder.class);

    /** replaces is the earlier placeholder dog this one takes over (same map location, likes and comments). */
    private record Sample(String replaces, String name, String furColor, String temperament, String pettingPolicy,
                          String campusFrequency, String location, String about, int likes,
                          double latitude, double longitude, String addedBy, String photo) { }

    private static final String ALEX = "Alex Lee";

    private static final List<Sample> SAMPLES = List.of(
            new Sample("Mochi", "Coyo", "Black, white and tan", "Alert and calm", "ask", "Every day", "Library lawn",
                    "Coyo is a tri-color shepherd mix who sits politely on the lawn and watches everyone go by.",
                    42, 37.3489, -121.9386, ALEX, "00000000-0000-4000-8000-000000000001.jpg"),
            new Sample("Luna", "Simba", "Golden", "Playful", "yes", "Most weekdays", "Benson Center",
                    "Simba is a fluffy golden doodle who is always up for a walk and a pat.",
                    37, 37.3497, -121.9405, "Priya Shah", "00000000-0000-4000-8000-000000000004.jpg"),
            new Sample("Pepper", "Oso", "Reddish brown", "Gentle", "ask", "Weekends", "Mission Gardens",
                    "Oso is a small curly red poodle mix who often rides in a stroller. Ask his owner before petting.",
                    29, 37.3492, -121.9419, "Jordan Kim", "00000000-0000-4000-8000-000000000003.jpg"),
            new Sample("Hazel", "Frolic", "Chocolate", "Friendly", "yes", "Every day", "Learning Commons",
                    "Frolic is a chocolate lab with a big smile who loves greeting people on the brick walkways.",
                    33, 37.3486, -121.9391, "Priya Shah", "00000000-0000-4000-8000-000000000002.jpg"),
            new Sample("Snowball", "Strommy", "Black", "Energetic", "ask", "A few times a month", "Mission Church",
                    "Strommy is a big, shaggy black doodle who walks with a golden doodle friend. Ask before petting.",
                    31, 37.3494, -121.9412, "Priya Shah", "00000000-0000-4000-8000-000000000005.jpg")
    );

    private final DogCatalog catalog;
    private final PhotoStorage photos;
    private final String publicUrl;

    public SampleDogSeeder(DogCatalog catalog, PhotoStorage photos,
                           @Value("${server.port:8080}") String port) {
        this.catalog = catalog;
        this.photos = photos;
        // The app rewrites the host of /api/photos URLs to the server it talks to.
        this.publicUrl = "http://localhost:" + port + "/api/photos/";
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        boolean empty = catalog.getDogCount() == 0;
        int changed = 0;
        for (Sample s : SAMPLES) {
            DogProfile dog = null;
            if (!empty) {
                dog = findUnclaimed(s.replaces());
                if (dog == null) {
                    continue;
                }
            }
            storePhoto(s.photo());
            List<String> urls = List.of(publicUrl + s.photo());
            if (dog == null) {
                dog = catalog.newDog(
                        s.name(), s.temperament(), "yes".equals(s.pettingPolicy()), s.campusFrequency());
                dog.setLastSeenLocation(s.latitude(), s.longitude());
                dog.setAddedBy(s.addedBy());
                for (int i = 0; i < s.likes(); i++) {
                    dog.addLike();
                }
                apply(dog, s, urls);
                catalog.addDog(dog);
            } else {
                // Keep the id, map location, likes, comments and added-by of the placeholder.
                dog.inputDetails(s.name(), s.temperament(), "yes".equals(s.pettingPolicy()), s.campusFrequency());
                apply(dog, s, urls);
                catalog.save(dog);
            }
            changed++;
        }
        if (changed > 0) {
            log.info("Seeded {} sample dogs.", changed);
        }
    }

    private static void apply(DogProfile dog, Sample s, List<String> urls) {
        dog.inputAppearance(s.furColor(), s.location(), s.about(), s.pettingPolicy());
        dog.setPhotoUrls(urls);
    }

    private DogProfile findUnclaimed(String name) {
        return catalog.searchByName(name).stream()
                .filter(d -> d.getName().equalsIgnoreCase(name) && d.getOwnerId() == null)
                .findFirst().orElse(null);
    }

    private void storePhoto(String name) {
        try (InputStream in = new ClassPathResource("seed-photos/" + name).getInputStream()) {
            photos.seed(name, in);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
