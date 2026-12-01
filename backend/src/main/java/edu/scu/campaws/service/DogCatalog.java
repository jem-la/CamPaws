package edu.scu.campaws.service;

import edu.scu.campaws.domain.DogProfile;
import edu.scu.campaws.repository.DogRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Optional;

/**
 * The one place the rest of the backend goes to read or change dog profiles. It adds the checks
 * (valid ids, search limits) that the database layer doesn't do. Methods are read-only unless
 * they're marked @Transactional.
 */
@Service
@Transactional(readOnly = true)
public class DogCatalog {
    public static final double DEFAULT_NEARBY_METERS = 1000;
    // Stops someone asking for the whole planet in one query.
    public static final double MAX_NEARBY_METERS = 50_000;

    private final DogRepository dogs;

    public DogCatalog(DogRepository dogs) {
        this.dogs = dogs;
    }

    /** Builds an unsaved profile with a fresh ID. Nothing is stored until it is passed to addDog. */
    @Transactional
    public DogProfile newDog(String name, String temperament, boolean canBePetted, String campusFrequency) {
        return new DogProfile(Math.toIntExact(dogs.nextDogId()), name, temperament, canBePetted, campusFrequency);
    }

    @Transactional
    public DogProfile addDog(DogProfile dog) {
        if (dog == null) {
            throw new IllegalArgumentException("Dog profile cannot be null.");
        }
        if (dogs.existsById(dog.getDogId())) {
            throw new IllegalArgumentException("A dog with this ID already exists.");
        }
        return dogs.save(dog);
    }

    @Transactional
    public DogProfile addDog(String name, String temperament, boolean canBePetted, String campusFrequency) {
        return addDog(newDog(name, temperament, canBePetted, campusFrequency));
    }

    @Transactional
    public DogProfile save(DogProfile dog) {
        if (dog == null || !dogs.existsById(dog.getDogId())) {
            throw new NoSuchElementException("Dog profile not found.");
        }
        return dogs.save(dog);
    }

    /** Photos, likes and comments are removed along with the profile. */
    @Transactional
    public void delete(DogProfile dog) {
        dogs.deleteById(dog.getDogId());
    }

    public Optional<DogProfile> findById(int dogId) {
        return dogs.findById(dogId);
    }

    public DogProfile requireById(int dogId) {
        if (dogId <= 0) {
            throw new NoSuchElementException("Dog profile not found.");
        }
        return findById(dogId).orElseThrow(() -> new NoSuchElementException("Dog profile not found."));
    }

    public List<DogProfile> allDogs() {
        return dogs.findAllByOrderByDogId();
    }

    // Search by name (partial match) and, optionally, only dogs that can or can't be petted.
    public List<DogProfile> findDogs(String query, Boolean canBePetted) {
        String q = normalizeFilter(query);
        String pattern = q == null ? "" : escapeLike(q);
        return canBePetted == null
                ? dogs.searchByName(pattern)
                : dogs.searchByNameAndPetting(pattern, canBePetted);
    }

    public List<DogProfile> searchByName(String name) {
        return findDogs(name, null);
    }

    public List<DogProfile> filterByAttributes(Boolean canBePetted) {
        return findDogs(null, canBePetted);
    }

    public List<DogProfile> findNearbyDogs(double latitude, double longitude) {
        return findNearbyDogs(latitude, longitude, DEFAULT_NEARBY_METERS);
    }

    // Uses the PostGIS distance query in DogRepository, so the radius is real meters.
    public List<DogProfile> findNearbyDogs(double latitude, double longitude, double radiusMeters) {
        DogProfile.validateCoordinates(latitude, longitude);
        if (!Double.isFinite(radiusMeters) || radiusMeters <= 0 || radiusMeters > MAX_NEARBY_METERS) {
            throw new IllegalArgumentException(
                    "Radius must be greater than 0 and at most " + (int) MAX_NEARBY_METERS + " meters.");
        }
        return dogs.findWithinMeters(latitude, longitude, radiusMeters);
    }

    public List<DogProfile> leaderboard() {
        return dogs.topLiked();
    }

    /** Same name (ignoring case and spacing) and fur colors that don't conflict (equal, or either blank). */
    public List<DogProfile> findDuplicates(String name, String furColor, Integer ignoreDogId) {
        String wantedName = normalizeFilter(name);
        if (wantedName == null) {
            return List.of();
        }
        String wantedFur = normalizeFilter(furColor);

        List<DogProfile> results = new ArrayList<>();
        for (DogProfile dog : dogs.findByNameIgnoreCase(wantedName)) {
            if (ignoreDogId != null && dog.getDogId() == ignoreDogId) {
                continue;
            }
            String dogFur = normalizeFilter(dog.getFurColor());
            if (wantedFur == null || dogFur == null || dogFur.equals(wantedFur)) {
                results.add(dog);
            }
        }
        return results;
    }

    // The increment happens in the database in one step, so two quick likes can't overwrite each other.
    @Transactional
    public DogProfile likeDog(int dogId) {
        requireById(dogId);

        if (dogs.incrementLikes(dogId) == 0) {
            throw new IllegalStateException("Like count has reached its maximum value.");
        }
        return requireById(dogId);
    }

    public long getDogCount() {
        return dogs.count();
    }

    private static String normalizeFilter(String value) {
        return value == null || value.isBlank() ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    /** Escapes LIKE wildcards so a search for "50%" matches literally. */
    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
